const mongoose = require('mongoose');
const Rack = require('../models/Rack');
const Item = require('../models/Item');
const auditService = require('./auditService');

class RackService {
  /**
   * Create a new rack with unique number validation
   * @param {Object} rackData - Rack data
   * @param {string} userId - ID of user creating the rack
   * @returns {Object} Creation result
   */
  /**
   * Create a new rack
   * @param {Object} rackData - Rack data
   * @param {string} userId - User creating the rack
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Creation result
   */
  async createRack(rackData, userId, request = null) {
    const startTime = Date.now();
    
    try {
      const { rackNumber, location, capacity, zone } = rackData;

      // Validate required fields
      if (!rackNumber) {
        throw new Error('Rack number is required');
      }

      // Validate capacity
      if (capacity !== undefined && (capacity < 1 || !Number.isInteger(capacity))) {
        throw new Error('Capacity must be a positive integer');
      }

      // Create rack object
      const rackObj = {
        rackNumber: rackNumber.trim().toUpperCase(),
        location: location ? location.trim() : '',
        capacity: capacity || 100,
        zone: zone ? zone.trim() : 'General',
        currentLoad: 0,
        isActive: true
      };

      // Create and save rack
      const rack = new Rack(rackObj);
      await rack.save();

      // Log the successful creation
      await auditService.logAction({
        action: 'create',
        entityType: 'rack',
        entityId: rack._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          rackNumber: rack.rackNumber,
          location: rack.location,
          capacity: rack.capacity,
          zone: rack.zone
        }
      });

      return {
        success: true,
        rack: rack.toJSON(),
        message: 'Rack created successfully'
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'create',
        entityType: 'rack',
        entityId: null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message
      });

      // Handle duplicate key errors
      if (error.code === 11000) {
        return {
          success: false,
          error: 'Rack number already exists'
        };
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get rack by ID or rack number
   * @param {string} rackId - Rack ID or rack number
   * @returns {Object} Rack data
   */
  async getRack(rackId) {
    try {
      // Try to find by rackNumber first, then by MongoDB _id
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      
      if (!rack) {
        // Check if it's a valid ObjectId before trying to find by _id
        if (mongoose.Types.ObjectId.isValid(rackId)) {
          rack = await Rack.findById(rackId);
        }
      }

      if (!rack) {
        return {
          success: false,
          error: 'Rack not found'
        };
      }

      return {
        success: true,
        rack: rack.toJSON()
      };
    } catch (error) {
      return {
        success: false,
        error: 'Rack not found'
      };
    }
  }

  /**
   * Update rack by ID or rack number
   * @param {string} rackId - Rack ID or rack number
   * @param {Object} updates - Fields to update
   * @param {string} userId - ID of user making the update
   * @returns {Object} Update result
   */
  /**
   * Update an existing rack
   * @param {string} rackId - Rack ID or rack number
   * @param {Object} updates - Updates to apply
   * @param {string} userId - User performing the update
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Update result
   */
  async updateRack(rackId, updates, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        await auditService.logAction({
          action: 'update',
          entityType: 'rack',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Rack not found',
          metadata: { attemptedRackId: rackId }
        });

        return {
          success: false,
          error: 'Rack not found'
        };
      }

      // Store original values for audit log
      const originalValues = {
        rackNumber: rack.rackNumber,
        location: rack.location,
        capacity: rack.capacity,
        zone: rack.zone,
        isActive: rack.isActive
      };

      // Validate updates
      const allowedUpdates = ['location', 'capacity', 'zone', 'isActive'];
      const updateKeys = Object.keys(updates);
      const isValidUpdate = updateKeys.every(key => allowedUpdates.includes(key));

      if (!isValidUpdate) {
        await auditService.logAction({
          action: 'update',
          entityType: 'rack',
          entityId: rack._id,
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

      // Validate capacity if being updated
      if (updates.capacity !== undefined) {
        if (updates.capacity < 1 || !Number.isInteger(updates.capacity)) {
          throw new Error('Capacity must be a positive integer');
        }
        
        // Check if new capacity is less than current load
        if (updates.capacity < rack.currentLoad) {
          throw new Error(`Cannot set capacity below current load (${rack.currentLoad})`);
        }
      }

      // Apply updates
      Object.keys(updates).forEach(key => {
        if (key === 'location' || key === 'zone') {
          rack[key] = updates[key] ? updates[key].trim() : '';
        } else {
          rack[key] = updates[key];
        }
      });

      await rack.save();

      // Log the successful update
      await auditService.logAction({
        action: 'update',
        entityType: 'rack',
        entityId: rack._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          rackNumber: rack.rackNumber,
          originalValues,
          newValues: updates
        }
      });

      return {
        success: true,
        rack: rack.toJSON(),
        message: 'Rack updated successfully'
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'update',
        entityType: 'rack',
        entityId: rack?._id || null,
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
   * Delete rack by ID or rack number
   * @param {string} rackId - Rack ID or rack number
   * @param {string} userId - ID of user deleting the rack
   * @returns {Object} Deletion result
   */
  /**
   * Delete a rack
   * @param {string} rackId - Rack ID or rack number
   * @param {string} userId - User performing the deletion
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Deletion result
   */
  async deleteRack(rackId, userId, request = null) {
    const startTime = Date.now();
    
    try {
      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        await auditService.logAction({
          action: 'delete',
          entityType: 'rack',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Rack not found',
          metadata: { attemptedRackId: rackId }
        });

        return {
          success: false,
          error: 'Rack not found'
        };
      }

      // Check if rack has items assigned
      const itemsInRack = await Item.countDocuments({ rackId: rack._id });
      if (itemsInRack > 0) {
        await auditService.logAction({
          action: 'delete',
          entityType: 'rack',
          entityId: rack._id,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: `Cannot delete rack with ${itemsInRack} items assigned`,
          metadata: { rackNumber: rack.rackNumber, itemsInRack }
        });

        return {
          success: false,
          error: `Cannot delete rack with ${itemsInRack} items assigned. Please move items first.`
        };
      }

      // Store rack data for audit log before deletion
      const rackData = {
        rackNumber: rack.rackNumber,
        location: rack.location,
        capacity: rack.capacity,
        zone: rack.zone
      };

      // Remove the rack
      await Rack.findByIdAndDelete(rack._id);

      // Log the successful deletion
      await auditService.logAction({
        action: 'delete',
        entityType: 'rack',
        entityId: rack._id,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: rackData
      });

      return {
        success: true,
        message: 'Rack deleted successfully',
        deletedRack: rackData
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'delete',
        entityType: 'rack',
        entityId: rack?._id || null,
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
   * Get rack contents (items in the rack)
   * @param {string} rackId - Rack ID or rack number
   * @returns {Object} Rack contents
   */
  async getRackContents(rackId) {
    try {
      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        return {
          success: false,
          error: 'Rack not found'
        };
      }

      // Get items in the rack
      const items = await rack.getContents();

      // Calculate actual load vs recorded load
      const actualLoad = await rack.getTotalItemsCount();
      const loadDiscrepancy = actualLoad !== rack.currentLoad;

      return {
        success: true,
        rack: rack.toJSON(),
        items: items.map(item => item.toJSON()),
        summary: {
          totalItems: items.length,
          totalQuantity: actualLoad,
          recordedLoad: rack.currentLoad,
          loadDiscrepancy,
          availableCapacity: rack.availableCapacity,
          utilizationPercentage: rack.utilizationPercentage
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
   * Validate rack capacity constraints
   * @param {string} rackId - Rack ID or rack number
   * @param {number} additionalQuantity - Additional quantity to check
   * @returns {Object} Validation result
   */
  async validateRackCapacity(rackId, additionalQuantity = 0) {
    try {
      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        return {
          success: false,
          error: 'Rack not found'
        };
      }

      if (!rack.isActive) {
        return {
          success: false,
          error: 'Rack is inactive'
        };
      }

      const canAccommodate = rack.canAccommodate(additionalQuantity);
      const actualLoad = await rack.getTotalItemsCount();

      return {
        success: true,
        validation: {
          canAccommodate,
          currentLoad: rack.currentLoad,
          actualLoad,
          capacity: rack.capacity,
          availableCapacity: rack.availableCapacity,
          requestedQuantity: additionalQuantity,
          wouldExceedCapacity: !canAccommodate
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
   * Assign item to rack
   * @param {string} itemId - Item ID
   * @param {string} rackId - Rack ID or rack number
   * @param {string} userId - User ID
   * @returns {Object} Assignment result
   */
  async assignItemToRack(itemId, rackId, userId) {
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        return {
          success: false,
          error: 'Item not found'
        };
      }

      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        return {
          success: false,
          error: 'Rack not found'
        };
      }

      if (!rack.isActive) {
        return {
          success: false,
          error: 'Cannot assign item to inactive rack'
        };
      }

      // Check if item is already in this rack
      if (item.rackId && item.rackId.toString() === rack._id.toString()) {
        return {
          success: false,
          error: 'Item is already assigned to this rack'
        };
      }

      // Validate capacity
      if (!rack.canAccommodate(item.quantity)) {
        return {
          success: false,
          error: `Insufficient rack capacity. Available: ${rack.availableCapacity}, Required: ${item.quantity}`
        };
      }

      // Store original rack for audit and capacity management
      const originalRackId = item.rackId;
      let originalRack = null;

      if (originalRackId) {
        originalRack = await Rack.findById(originalRackId);
      }

      // Update item assignment
      item.rackId = rack._id;
      await item.save();

      // Update rack loads
      if (originalRack) {
        await originalRack.removeItems(item.quantity);
      }
      await rack.addItems(item.quantity);

      // Log the assignment
      await this._logAction('update', 'item', item._id, userId, {
        itemId: item.itemId,
        action: 'rack_assignment',
        originalRackId: originalRackId,
        newRackId: rack._id,
        rackNumber: rack.rackNumber,
        quantity: item.quantity
      });

      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        rack: rack.toJSON(),
        message: `Item assigned to rack ${rack.rackNumber} successfully`
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Move item from one rack to another
   * @param {string} itemId - Item ID
   * @param {string} newRackId - New rack ID or rack number
   * @param {string} userId - User ID
   * @returns {Object} Move result
   */
  async moveItem(itemId, newRackId, userId) {
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        return {
          success: false,
          error: 'Item not found'
        };
      }

      if (!item.rackId) {
        return {
          success: false,
          error: 'Item is not currently assigned to any rack'
        };
      }

      // Find the new rack
      let newRack = await Rack.findOne({ rackNumber: newRackId.toUpperCase() });
      if (!newRack && mongoose.Types.ObjectId.isValid(newRackId)) {
        newRack = await Rack.findById(newRackId);
      }

      if (!newRack) {
        return {
          success: false,
          error: 'Destination rack not found'
        };
      }

      if (!newRack.isActive) {
        return {
          success: false,
          error: 'Cannot move item to inactive rack'
        };
      }

      // Check if item is already in the destination rack
      if (item.rackId.toString() === newRack._id.toString()) {
        return {
          success: false,
          error: 'Item is already in the destination rack'
        };
      }

      // Validate destination rack capacity
      if (!newRack.canAccommodate(item.quantity)) {
        return {
          success: false,
          error: `Insufficient capacity in destination rack. Available: ${newRack.availableCapacity}, Required: ${item.quantity}`
        };
      }

      // Get original rack
      const originalRack = await Rack.findById(item.rackId);
      if (!originalRack) {
        return {
          success: false,
          error: 'Original rack not found'
        };
      }

      // Update item assignment
      const originalRackId = item.rackId;
      item.rackId = newRack._id;
      await item.save();

      // Update rack loads
      await originalRack.removeItems(item.quantity);
      await newRack.addItems(item.quantity);

      // Log the move
      await this._logAction('update', 'item', item._id, userId, {
        itemId: item.itemId,
        action: 'rack_move',
        originalRackId: originalRackId,
        originalRackNumber: originalRack.rackNumber,
        newRackId: newRack._id,
        newRackNumber: newRack.rackNumber,
        quantity: item.quantity
      });

      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        originalRack: originalRack.toJSON(),
        newRack: newRack.toJSON(),
        message: `Item moved from rack ${originalRack.rackNumber} to ${newRack.rackNumber} successfully`
      };
    } catch (error) {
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
  async removeItemFromRack(itemId, userId) {
    try {
      // Find the item
      let item = await Item.findOne({ itemId });
      if (!item && mongoose.Types.ObjectId.isValid(itemId)) {
        item = await Item.findById(itemId);
      }

      if (!item) {
        return {
          success: false,
          error: 'Item not found'
        };
      }

      if (!item.rackId) {
        return {
          success: false,
          error: 'Item is not assigned to any rack'
        };
      }

      // Get the rack
      const rack = await Rack.findById(item.rackId);
      if (!rack) {
        return {
          success: false,
          error: 'Assigned rack not found'
        };
      }

      // Store original rack for audit
      const originalRackId = item.rackId;
      const originalRackNumber = rack.rackNumber;

      // Remove item from rack
      item.rackId = null;
      await item.save();

      // Update rack load
      await rack.removeItems(item.quantity);

      // Log the removal
      await this._logAction('update', 'item', item._id, userId, {
        itemId: item.itemId,
        action: 'rack_removal',
        originalRackId: originalRackId,
        originalRackNumber: originalRackNumber,
        quantity: item.quantity
      });

      await item.populate(['rackId', 'createdBy']);

      return {
        success: true,
        item: item.toJSON(),
        rack: rack.toJSON(),
        message: `Item removed from rack ${originalRackNumber} successfully`
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Search racks with filtering capabilities
   * @param {Object} criteria - Search criteria
   * @returns {Object} Search results
   */
  async searchRacks(criteria = {}) {
    try {
      const {
        searchTerm,
        zone,
        isActive,
        minCapacity,
        maxCapacity,
        minUtilization,
        maxUtilization,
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
          { rackNumber: { $regex: searchTerm, $options: 'i' } },
          { location: { $regex: searchTerm, $options: 'i' } },
          { zone: { $regex: searchTerm, $options: 'i' } }
        ];
      }

      // Zone filter
      if (zone) {
        query.zone = { $regex: zone, $options: 'i' };
      }

      // Active status filter
      if (isActive !== undefined) {
        query.isActive = isActive === 'true' || isActive === true;
      }

      // Capacity range filter
      if (minCapacity !== undefined || maxCapacity !== undefined) {
        query.capacity = {};
        if (minCapacity !== undefined) query.capacity.$gte = minCapacity;
        if (maxCapacity !== undefined) query.capacity.$lte = maxCapacity;
      }

      // Build sort object
      const sort = {};
      sort[sortBy] = sortOrder === 'asc' ? 1 : -1;

      // Calculate pagination
      const skip = (page - 1) * limit;

      // Execute query
      let racks = await Rack.find(query)
        .sort(sort)
        .skip(skip)
        .limit(limit);

      const totalCount = await Rack.countDocuments(query);

      // Apply utilization filter if specified (post-query filtering)
      if (minUtilization !== undefined || maxUtilization !== undefined) {
        racks = racks.filter(rack => {
          const utilization = rack.utilizationPercentage;
          if (minUtilization !== undefined && utilization < minUtilization) return false;
          if (maxUtilization !== undefined && utilization > maxUtilization) return false;
          return true;
        });
      }

      // Calculate pagination info
      const totalPages = Math.ceil(totalCount / limit);
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      return {
        success: true,
        racks: racks.map(rack => rack.toJSON()),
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
   * Get racks by zone
   * @param {string} zone - Zone name
   * @returns {Object} Racks in zone
   */
  async getRacksByZone(zone) {
    try {
      const racks = await Rack.findByZone(zone);
      
      return {
        success: true,
        racks: racks.map(rack => rack.toJSON()),
        zone
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get available racks (not full)
   * @param {number} minCapacity - Minimum available capacity required
   * @returns {Object} Available racks
   */
  async getAvailableRacks(minCapacity = 1) {
    try {
      const racks = await Rack.findAvailable(minCapacity);
      
      return {
        success: true,
        racks: racks.map(rack => rack.toJSON()),
        minCapacity
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Sync rack current load with actual items
   * @param {string} rackId - Rack ID or rack number
   * @param {string} userId - User ID
   * @returns {Object} Sync result
   */
  async syncRackLoad(rackId, userId) {
    try {
      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        return {
          success: false,
          error: 'Rack not found'
        };
      }

      const originalLoad = rack.currentLoad;
      await rack.syncCurrentLoad();
      const newLoad = rack.currentLoad;

      // Log the sync if there was a discrepancy
      if (originalLoad !== newLoad) {
        await this._logAction('update', 'rack', rack._id, userId, {
          rackNumber: rack.rackNumber,
          action: 'load_sync',
          originalLoad,
          newLoad,
          discrepancy: newLoad - originalLoad
        });
      }

      return {
        success: true,
        rack: rack.toJSON(),
        sync: {
          originalLoad,
          newLoad,
          discrepancy: newLoad - originalLoad,
          hadDiscrepancy: originalLoad !== newLoad
        },
        message: originalLoad !== newLoad 
          ? `Rack load synced. Discrepancy of ${newLoad - originalLoad} corrected.`
          : 'Rack load is already in sync'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

}

module.exports = new RackService();