const mongoose = require('mongoose');
const Item = require('../models/Item');
const Rack = require('../models/Rack');
const auditService = require('./auditService');

class ItemService {
  /**
   * Create a new item with validation and unique ID generation
   * @param {Object} itemData - Item data
   * @param {string} userId - ID of user creating the item
   * @returns {Object} Creation result
   */
  /**
   * Create a new inventory item
   * @param {Object} itemData - Item data
   * @param {string} userId - User creating the item
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Creation result
   */
  async createItem(itemData, userId, request = null) {
    const startTime = Date.now();
    
    try {
      const { name, description, quantity, category, rackId, metadata } = itemData;

      // Validate required fields
      if (!name || quantity === undefined || quantity === null) {
        throw new Error('Item name and quantity are required');
      }

      // Validate quantity
      if (quantity < 0) {
        throw new Error('Quantity cannot be negative');
      }

      if (!Number.isInteger(quantity)) {
        throw new Error('Quantity must be a whole number');
      }

      // Validate rack assignment if provided
      if (rackId) {
        const rack = await Rack.findById(rackId);
        if (!rack) {
          throw new Error('Invalid rack ID provided');
        }
        if (!rack.isActive) {
          throw new Error('Cannot assign item to inactive rack');
        }
      }

      // Create item object
      const itemObj = {
        name: name.trim(),
        description: description ? description.trim() : '',
        quantity,
        category: category ? category.trim() : 'General',
        rackId: rackId || null,
        createdBy: userId,
        metadata: metadata || {}
      };

      // Create and save item
      const item = new Item(itemObj);
      await item.save();

      // Log the creation using centralized audit service
      await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: item._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          itemId: item.itemId,
          name: item.name,
          quantity: item.quantity,
          category: item.category,
          rackId: item.rackId
        }
      });

      // Populate references for response
      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        message: 'Item created successfully'
      };
    } catch (error) {
      // Log the error using centralized audit service
      await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      // Handle duplicate key errors
      if (error.code === 11000) {
        const field = Object.keys(error.keyPattern)[0];
        return {
          success: false,
          error: `Item with this ${field} already exists`
        };
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get item by ID
   * @param {string} itemId - Item ID or MongoDB ObjectId
   * @returns {Object} Item data
   */
  async getItem(itemId) {
    try {
      // Try to find by itemId first, then by MongoDB _id
      let item = await Item.findOne({ itemId }).populate(['rackId', 'createdBy']);
      
      if (!item) {
        // Check if it's a valid ObjectId before trying to find by _id
        if (mongoose.Types.ObjectId.isValid(itemId)) {
          item = await Item.findById(itemId).populate(['rackId', 'createdBy']);
        }
      }

      if (!item) {
        return {
          success: false,
          error: 'Item not found'
        };
      }

      return {
        success: true,
        item: item.toJSON()
      };
    } catch (error) {
      return {
        success: false,
        error: 'Item not found'
      };
    }
  }

  /**
   * Update item by ID
   * @param {string} itemId - Item ID or MongoDB ObjectId
   * @param {Object} updates - Fields to update
   * @param {string} userId - ID of user making the update
   * @returns {Object} Update result
   */
  /**
   * Update an existing inventory item
   * @param {string} itemId - Item ID
   * @param {Object} updates - Updates to apply
   * @param {string} userId - User performing the update
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Update result
   */
  async updateItem(itemId, updates, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        await auditService.logAction({
          action: 'update',
          entityType: 'item',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Item not found',
          metadata: { attemptedItemId: itemId }
        });

        return {
          success: false,
          error: 'Item not found'
        };
      }

      // Store original values for audit log
      const originalValues = {
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        category: item.category,
        rackId: item.rackId
      };

      // Validate updates
      const allowedUpdates = ['name', 'description', 'quantity', 'category', 'rackId', 'metadata'];
      const updateKeys = Object.keys(updates);
      const isValidUpdate = updateKeys.every(key => allowedUpdates.includes(key));

      if (!isValidUpdate) {
        await auditService.logAction({
          action: 'update',
          entityType: 'item',
          entityId: item._id,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Invalid update fields provided',
          metadata: { invalidFields: updateKeys.filter(key => !allowedUpdates.includes(key)) }
        });

        return {
          success: false,
          error: 'Invalid update fields provided'
        };
      }

      // Validate quantity if being updated
      if (updates.quantity !== undefined) {
        if (updates.quantity < 0) {
          throw new Error('Quantity cannot be negative');
        }
        if (!Number.isInteger(updates.quantity)) {
          throw new Error('Quantity must be a whole number');
        }
      }

      // Validate rack assignment if being updated
      if (updates.rackId !== undefined) {
        if (updates.rackId) {
          const rack = await Rack.findById(updates.rackId);
          if (!rack) {
            throw new Error('Invalid rack ID provided');
          }
          if (!rack.isActive) {
            throw new Error('Cannot assign item to inactive rack');
          }
        }
      }

      // Apply updates
      Object.keys(updates).forEach(key => {
        if (key === 'metadata' && updates[key]) {
          // Merge metadata instead of replacing
          item.metadata = { ...item.metadata, ...updates[key] };
        } else {
          item[key] = updates[key];
        }
      });

      await item.save();

      // Log the successful update
      await auditService.logAction({
        action: 'update',
        entityType: 'item',
        entityId: item._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          itemId: item.itemId,
          originalValues,
          newValues: updates
        }
      });

      // Populate references for response
      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        message: 'Item updated successfully'
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'update',
        entityType: 'item',
        entityId: item?._id || null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Delete item by ID with referential integrity checks
   * @param {string} itemId - Item ID or MongoDB ObjectId
   * @param {string} userId - ID of user deleting the item
   * @returns {Object} Deletion result
   */
  /**
   * Delete an inventory item
   * @param {string} itemId - Item ID
   * @param {string} userId - User performing the deletion
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Deletion result
   */
  async deleteItem(itemId, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        await auditService.logAction({
          action: 'delete',
          entityType: 'item',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Item not found',
          metadata: { attemptedItemId: itemId }
        });

        return {
          success: false,
          error: 'Item not found'
        };
      }

      // Store item data for audit log before deletion
      const itemData = {
        itemId: item.itemId,
        name: item.name,
        quantity: item.quantity,
        rackId: item.rackId,
        category: item.category
      };

      // Remove the item
      await Item.findByIdAndDelete(item._id);

      // Log the successful deletion
      await auditService.logAction({
        action: 'delete',
        entityType: 'item',
        entityId: item._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: itemData
      });

      return {
        success: true,
        message: 'Item deleted successfully',
        deletedItem: itemData
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'delete',
        entityType: 'item',
        entityId: item?._id || null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Search items with filtering capabilities
   * @param {Object} criteria - Search criteria
   * @returns {Object} Search results
   */
  async searchItems(criteria = {}) {
    try {
      const {
        searchTerm,
        category,
        rackId,
        minQuantity,
        maxQuantity,
        createdBy,
        sortBy = 'createdAt',
        sortOrder = 'desc',
        page = 1,
        limit = 50
      } = criteria;

      // Build query
      const query = {};

      // Text search across multiple fields
      if (searchTerm) {
        query.$or = [
          { itemId: { $regex: searchTerm, $options: 'i' } },
          { name: { $regex: searchTerm, $options: 'i' } },
          { description: { $regex: searchTerm, $options: 'i' } },
          { category: { $regex: searchTerm, $options: 'i' } }
        ];
      }

      // Category filter
      if (category) {
        query.category = { $regex: category, $options: 'i' };
      }

      // Rack filter
      if (rackId) {
        query.rackId = rackId;
      }

      // Quantity range filter
      if (minQuantity !== undefined || maxQuantity !== undefined) {
        query.quantity = {};
        if (minQuantity !== undefined) query.quantity.$gte = minQuantity;
        if (maxQuantity !== undefined) query.quantity.$lte = maxQuantity;
      }

      // Created by filter
      if (createdBy) {
        query.createdBy = createdBy;
      }

      // Build sort object
      const sort = {};
      sort[sortBy] = sortOrder === 'asc' ? 1 : -1;

      // Calculate pagination
      const skip = (page - 1) * limit;

      // Execute query
      const [items, totalCount] = await Promise.all([
        Item.find(query)
          .populate(['rackId', 'createdBy'])
          .sort(sort)
          .skip(skip)
          .limit(limit),
        Item.countDocuments(query)
      ]);

      // Calculate pagination info
      const totalPages = Math.ceil(totalCount / limit);
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      return {
        success: true,
        items: items.map(item => item.toJSON()),
        pagination: {
          currentPage: page,
          totalPages,
          totalItems: totalCount,
          itemsPerPage: limit,
          hasNextPage,
          hasPrevPage
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get items by category
   * @param {string} category - Category name
   * @returns {Object} Items in category
   */
  async getItemsByCategory(category) {
    try {
      const items = await Item.findByCategory(category);
      
      return {
        success: true,
        items: items.map(item => item.toJSON()),
        category
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get items by rack
   * @param {string} rackId - Rack ID
   * @returns {Object} Items in rack
   */
  async getItemsByRack(rackId) {
    try {
      const items = await Item.findByRack(rackId);
      
      return {
        success: true,
        items: items.map(item => item.toJSON()),
        rackId
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get low stock items
   * @param {number} threshold - Stock threshold (default: 10)
   * @returns {Object} Low stock items
   */
  async getLowStockItems(threshold = 10) {
    try {
      const items = await Item.findLowStock(threshold);
      
      return {
        success: true,
        items: items.map(item => item.toJSON()),
        threshold
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Assign item to rack
   * @param {string} itemId - Item ID
   * @param {string} rackId - Rack ID
   * @param {string} userId - User ID
   * @returns {Object} Assignment result
   */
  /**
   * Assign an item to a rack
   * @param {string} itemId - Item ID
   * @param {string} rackId - Rack ID
   * @param {string} userId - User performing the assignment
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Assignment result
   */
  async assignToRack(itemId, rackId, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        await auditService.logAction({
          action: 'assign',
          entityType: 'item',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Item not found',
          metadata: { attemptedItemId: itemId, rackId }
        });

        return {
          success: false,
          error: 'Item not found'
        };
      }

      // Validate rack
      const rack = await Rack.findById(rackId);
      if (!rack) {
        await auditService.logAction({
          action: 'assign',
          entityType: 'item',
          entityId: item._id,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Rack not found',
          metadata: { itemId: item.itemId, attemptedRackId: rackId }
        });

        return {
          success: false,
          error: 'Rack not found'
        };
      }

      if (!rack.isActive) {
        await auditService.logAction({
          action: 'assign',
          entityType: 'item',
          entityId: item._id,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Cannot assign item to inactive rack',
          metadata: { itemId: item.itemId, rackId: rack._id, rackNumber: rack.rackNumber }
        });

        return {
          success: false,
          error: 'Cannot assign item to inactive rack'
        };
      }

      // Store original rack for audit
      const originalRackId = item.rackId;

      // Assign to rack
      await item.assignToRack(rackId);

      // Log the successful assignment
      await auditService.logAction({
        action: 'assign',
        entityType: 'item',
        entityId: item._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          itemId: item.itemId,
          action: 'rack_assignment',
          originalRackId,
          newRackId: rackId,
          rackNumber: rack.rackNumber
        }
      });

      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        message: 'Item assigned to rack successfully'
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'assign',
        entityType: 'item',
        entityId: item?._id || null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Remove item from rack
   * @param {string} itemId - Item ID
   * @param {string} userId - User ID
   * @returns {Object} Removal result
   */
  /**
   * Remove an item from its rack
   * @param {string} itemId - Item ID
   * @param {string} userId - User performing the removal
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Removal result
   */
  async removeFromRack(itemId, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        await auditService.logAction({
          action: 'unassign',
          entityType: 'item',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Item not found',
          metadata: { attemptedItemId: itemId }
        });

        return {
          success: false,
          error: 'Item not found'
        };
      }

      // Store original rack for audit
      const originalRackId = item.rackId;

      if (!originalRackId) {
        await auditService.logAction({
          action: 'unassign',
          entityType: 'item',
          entityId: item._id,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Item is not assigned to any rack',
          metadata: { itemId: item.itemId }
        });

        return {
          success: false,
          error: 'Item is not assigned to any rack'
        };
      }

      // Remove from rack
      await item.removeFromRack();

      // Log the successful removal
      await auditService.logAction({
        action: 'unassign',
        entityType: 'item',
        entityId: item._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          itemId: item.itemId,
          action: 'rack_removal',
          originalRackId,
          newRackId: null
        }
      });

      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        message: 'Item removed from rack successfully'
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'unassign',
        entityType: 'item',
        entityId: item?._id || null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update item quantity
   * @param {string} itemId - Item ID
   * @param {number} newQuantity - New quantity
   * @param {string} userId - User ID
   * @returns {Object} Update result
   */
  /**
   * Update item quantity
   * @param {string} itemId - Item ID
   * @param {number} newQuantity - New quantity
   * @param {string} userId - User performing the update
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Update result
   */
  async updateQuantity(itemId, newQuantity, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        await auditService.logAction({
          action: 'update',
          entityType: 'item',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Item not found',
          metadata: { attemptedItemId: itemId, newQuantity }
        });

        return {
          success: false,
          error: 'Item not found'
        };
      }

      const originalQuantity = item.quantity;

      // Update quantity
      await item.updateQuantity(newQuantity);

      // Log the successful quantity update
      await auditService.logAction({
        action: 'update',
        entityType: 'item',
        entityId: item._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          itemId: item.itemId,
          action: 'quantity_update',
          originalQuantity,
          newQuantity
        }
      });

      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        message: 'Item quantity updated successfully'
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'update',
        entityType: 'item',
        entityId: item?._id || null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = new ItemService();