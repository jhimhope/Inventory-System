const express = require('express');
const itemService = require('../services/itemService');
const { authenticate, authorize } = require('../middleware/auth');
const { validateRequest, asyncHandler } = require('../middleware/errorHandler');
const { itemSchemas } = require('../utils/validation');

const router = express.Router();

/**
 * GET /items
 * Search and list items with filtering
 */
router.get('/', 
  authenticate, 
  validateRequest({ query: itemSchemas.search.query }),
  asyncHandler(async (req, res) => {
    const {
      searchTerm,
      category,
      rackId,
      minQuantity,
      maxQuantity,
      createdBy,
      sortBy,
      sortOrder,
      page,
      limit
    } = req.query;

    // Convert string numbers to integers
    const criteria = {
      searchTerm,
      category,
      rackId,
      minQuantity: minQuantity ? parseInt(minQuantity) : undefined,
      maxQuantity: maxQuantity ? parseInt(maxQuantity) : undefined,
      createdBy,
      sortBy,
      sortOrder,
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 50
    };

    const result = await itemService.searchItems(criteria);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'SEARCH_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Items retrieved successfully',
      data: {
        items: result.items,
        pagination: result.pagination
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * POST /items
 * Create a new item
 */
router.post('/',
  authenticate,
  validateRequest(itemSchemas.create),
  asyncHandler(async (req, res) => {
    const itemData = req.body;
    const userId = req.user.id;

    const result = await itemService.createItem(itemData, userId, req);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ITEM_CREATION_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(201).json({
      success: true,
      message: result.message,
      data: {
        item: result.item
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * GET /items/category/:category
 * Get items by category
 */
router.get('/category/:category', authenticate, async (req, res) => {
  try {
    const { category } = req.params;

    const result = await itemService.getItemsByCategory(category);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'CATEGORY_FETCH_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Items retrieved successfully',
      data: {
        items: result.items,
        category: result.category
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'CATEGORY_FETCH_ERROR',
        message: 'Failed to retrieve items by category',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /items/rack/:rackId
 * Get items by rack
 */
router.get('/rack/:rackId', authenticate, async (req, res) => {
  try {
    const { rackId } = req.params;

    const result = await itemService.getItemsByRack(rackId);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'RACK_ITEMS_FETCH_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Items retrieved successfully',
      data: {
        items: result.items,
        rackId: result.rackId
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_ITEMS_FETCH_ERROR',
        message: 'Failed to retrieve items by rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /items/low-stock/:threshold?
 * Get low stock items
 */
router.get('/low-stock/:threshold?', authenticate, async (req, res) => {
  try {
    const threshold = req.params.threshold ? parseInt(req.params.threshold) : 10;

    if (isNaN(threshold) || threshold < 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_THRESHOLD',
          message: 'Threshold must be a non-negative number',
          timestamp: new Date().toISOString()
        }
      });
    }

    const result = await itemService.getLowStockItems(threshold);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'LOW_STOCK_FETCH_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Low stock items retrieved successfully',
      data: {
        items: result.items,
        threshold: result.threshold
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'LOW_STOCK_FETCH_ERROR',
        message: 'Failed to retrieve low stock items',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /items/:id
 * Get a specific item by ID
 */
router.get('/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await itemService.getItem(id);

    if (!result.success) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'ITEM_NOT_FOUND',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Item retrieved successfully',
      data: {
        item: result.item
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'ITEM_FETCH_ERROR',
        message: 'Failed to retrieve item',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * PUT /items/:id
 * Update a specific item
 */
router.put('/:id', 
  authenticate, 
  validateRequest(itemSchemas.update),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const updates = req.body;
    const userId = req.user.id;

    // Validate that there are updates to apply
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_UPDATES_PROVIDED',
          message: 'No update fields provided',
          timestamp: new Date().toISOString()
        }
      });
    }

    const result = await itemService.updateItem(id, updates, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'ITEM_UPDATE_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * DELETE /items/:id
 * Delete a specific item
 */
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const result = await itemService.deleteItem(id, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'ITEM_DELETE_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        deletedItem: result.deletedItem
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'ITEM_DELETE_ERROR',
        message: 'Failed to delete item',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /items/:id/assign-rack
 * Assign item to a rack
 */
router.post('/:id/assign-rack',
  authenticate,
  validateRequest(itemSchemas.assignRack),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rackId } = req.body;
    const userId = req.user.id;

    const result = await itemService.assignToRack(id, rackId, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_ASSIGNMENT_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * POST /items/:id/remove-rack
 * Remove item from rack
 */
router.post('/:id/remove-rack', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const result = await itemService.removeFromRack(id, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_REMOVAL_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_REMOVAL_ERROR',
        message: 'Failed to remove item from rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * PUT /items/:id/quantity
 * Update item quantity
 */
router.put('/:id/quantity',
  authenticate,
  validateRequest(itemSchemas.updateQuantity),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { quantity } = req.body;
    const userId = req.user.id;

    const result = await itemService.updateQuantity(id, quantity, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'QUANTITY_UPDATE_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item
      },
      timestamp: new Date().toISOString()
    });
  })
);

module.exports = router;