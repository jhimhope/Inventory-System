const express = require('express');
const rackService = require('../services/rackService');
const { authenticate, validateFields } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /racks
 * Search and list racks with filtering
 */
router.get('/', authenticate, async (req, res) => {
  try {
    const {
      searchTerm,
      zone,
      isActive,
      minCapacity,
      maxCapacity,
      minUtilization,
      maxUtilization,
      sortBy,
      sortOrder,
      page,
      limit
    } = req.query;

    // Convert string numbers to integers
    const criteria = {
      searchTerm,
      zone,
      isActive,
      minCapacity: minCapacity ? parseInt(minCapacity) : undefined,
      maxCapacity: maxCapacity ? parseInt(maxCapacity) : undefined,
      minUtilization: minUtilization ? parseInt(minUtilization) : undefined,
      maxUtilization: maxUtilization ? parseInt(maxUtilization) : undefined,
      sortBy,
      sortOrder,
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 50
    };

    const result = await rackService.searchRacks(criteria);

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
      message: 'Racks retrieved successfully',
      data: {
        racks: result.racks,
        pagination: result.pagination
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACKS_FETCH_ERROR',
        message: 'Failed to retrieve racks',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /racks
 * Create a new rack
 */
router.post('/',
  authenticate,
  validateFields(['rackNumber']),
  async (req, res) => {
    try {
      const rackData = req.body;
      const userId = req.user.id;

      const result = await rackService.createRack(rackData, userId, req);

      if (!result.success) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'RACK_CREATION_ERROR',
            message: result.error,
            timestamp: new Date().toISOString()
          }
        });
      }

      res.status(201).json({
        success: true,
        message: result.message,
        data: {
          rack: result.rack
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'RACK_CREATION_ERROR',
          message: 'Failed to create rack',
          timestamp: new Date().toISOString()
        }
      });
    }
  }
);

/**
 * GET /racks/zone/:zone
 * Get racks by zone
 */
router.get('/zone/:zone', authenticate, async (req, res) => {
  try {
    const { zone } = req.params;

    const result = await rackService.getRacksByZone(zone);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ZONE_FETCH_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Racks retrieved successfully',
      data: {
        racks: result.racks,
        zone: result.zone
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'ZONE_FETCH_ERROR',
        message: 'Failed to retrieve racks by zone',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /racks/available/:minCapacity?
 * Get available racks (not full)
 */
router.get('/available/:minCapacity?', authenticate, async (req, res) => {
  try {
    const minCapacity = req.params.minCapacity ? parseInt(req.params.minCapacity) : 1;

    if (isNaN(minCapacity) || minCapacity < 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_CAPACITY',
          message: 'Minimum capacity must be a non-negative number',
          timestamp: new Date().toISOString()
        }
      });
    }

    const result = await rackService.getAvailableRacks(minCapacity);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'AVAILABLE_RACKS_FETCH_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Available racks retrieved successfully',
      data: {
        racks: result.racks,
        minCapacity: result.minCapacity
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'AVAILABLE_RACKS_FETCH_ERROR',
        message: 'Failed to retrieve available racks',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /racks/:id
 * Get a specific rack by ID or rack number
 */
router.get('/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await rackService.getRack(id);

    if (!result.success) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'RACK_NOT_FOUND',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Rack retrieved successfully',
      data: {
        rack: result.rack
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_FETCH_ERROR',
        message: 'Failed to retrieve rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * PUT /racks/:id
 * Update a specific rack
 */
router.put('/:id', authenticate, async (req, res) => {
  try {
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

    const result = await rackService.updateRack(id, updates, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_UPDATE_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        rack: result.rack
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_UPDATE_ERROR',
        message: 'Failed to update rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * DELETE /racks/:id
 * Delete a specific rack
 */
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const result = await rackService.deleteRack(id, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_DELETE_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        deletedRack: result.deletedRack
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_DELETE_ERROR',
        message: 'Failed to delete rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /racks/:id/contents
 * Get rack contents (items in the rack)
 */
router.get('/:id/contents', authenticate, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await rackService.getRackContents(id);

    if (!result.success) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'RACK_NOT_FOUND',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Rack contents retrieved successfully',
      data: {
        rack: result.rack,
        items: result.items,
        summary: result.summary
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_CONTENTS_FETCH_ERROR',
        message: 'Failed to retrieve rack contents',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /racks/:id/validate-capacity/:quantity?
 * Validate rack capacity constraints
 */
router.get('/:id/validate-capacity/:quantity?', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const quantity = req.params.quantity ? parseInt(req.params.quantity) : 0;

    if (isNaN(quantity) || quantity < 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_QUANTITY',
          message: 'Quantity must be a non-negative number',
          timestamp: new Date().toISOString()
        }
      });
    }

    const result = await rackService.validateRackCapacity(id, quantity);

    if (!result.success) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'RACK_NOT_FOUND',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Rack capacity validation completed',
      data: {
        validation: result.validation
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'CAPACITY_VALIDATION_ERROR',
        message: 'Failed to validate rack capacity',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /racks/:id/sync-load
 * Sync rack current load with actual items
 */
router.post('/:id/sync-load', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const result = await rackService.syncRackLoad(id, userId);

    if (!result.success) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'RACK_NOT_FOUND',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        rack: result.rack,
        sync: result.sync
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_SYNC_ERROR',
        message: 'Failed to sync rack load',
        timestamp: new Date().toISOString()
      }
    });
  }
});

module.exports = router;