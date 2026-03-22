const express = require('express');
const rackService = require('../services/rackService');
const { authenticate, validateFields } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /assignments/assign
 * Assign item to rack
 */
router.post('/assign',
  authenticate,
  validateFields(['itemId', 'rackId']),
  async (req, res) => {
    try {
      const { itemId, rackId } = req.body;
      const userId = req.user.id;

      const result = await rackService.assignItemToRack(itemId, rackId, userId);

      if (!result.success) {
        const statusCode = result.error.includes('not found') ? 404 : 400;
        return res.status(statusCode).json({
          success: false,
          error: {
            code: 'ASSIGNMENT_ERROR',
            message: result.error,
            timestamp: new Date().toISOString()
          }
        });
      }

      res.status(200).json({
        success: true,
        message: result.message,
        data: {
          item: result.item,
          rack: result.rack
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'ASSIGNMENT_ERROR',
          message: 'Failed to assign item to rack',
          timestamp: new Date().toISOString()
        }
      });
    }
  }
);

/**
 * POST /assignments/move
 * Move item from one rack to another
 */
router.post('/move',
  authenticate,
  validateFields(['itemId', 'newRackId']),
  async (req, res) => {
    try {
      const { itemId, newRackId } = req.body;
      const userId = req.user.id;

      const result = await rackService.moveItem(itemId, newRackId, userId);

      if (!result.success) {
        const statusCode = result.error.includes('not found') ? 404 : 400;
        return res.status(statusCode).json({
          success: false,
          error: {
            code: 'MOVE_ERROR',
            message: result.error,
            timestamp: new Date().toISOString()
          }
        });
      }

      res.status(200).json({
        success: true,
        message: result.message,
        data: {
          item: result.item,
          originalRack: result.originalRack,
          newRack: result.newRack
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'MOVE_ERROR',
          message: 'Failed to move item between racks',
          timestamp: new Date().toISOString()
        }
      });
    }
  }
);

/**
 * POST /assignments/remove
 * Remove item from rack
 */
router.post('/remove',
  authenticate,
  validateFields(['itemId']),
  async (req, res) => {
    try {
      const { itemId } = req.body;
      const userId = req.user.id;

      const result = await rackService.removeItemFromRack(itemId, userId);

      if (!result.success) {
        const statusCode = result.error.includes('not found') ? 404 : 400;
        return res.status(statusCode).json({
          success: false,
          error: {
            code: 'REMOVAL_ERROR',
            message: result.error,
            timestamp: new Date().toISOString()
          }
        });
      }

      res.status(200).json({
        success: true,
        message: result.message,
        data: {
          item: result.item,
          rack: result.rack
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'REMOVAL_ERROR',
          message: 'Failed to remove item from rack',
          timestamp: new Date().toISOString()
        }
      });
    }
  }
);

/**
 * POST /assignments/:itemId/assign/:rackId
 * Alternative endpoint: Assign item to rack using URL parameters
 */
router.post('/:itemId/assign/:rackId', authenticate, async (req, res) => {
  try {
    const { itemId, rackId } = req.params;
    const userId = req.user.id;

    const result = await rackService.assignItemToRack(itemId, rackId, userId);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'ASSIGNMENT_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item,
        rack: result.rack
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'ASSIGNMENT_ERROR',
        message: 'Failed to assign item to rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /assignments/:itemId/move/:newRackId
 * Alternative endpoint: Move item to new rack using URL parameters
 */
router.post('/:itemId/move/:newRackId', authenticate, async (req, res) => {
  try {
    const { itemId, newRackId } = req.params;
    const userId = req.user.id;

    const result = await rackService.moveItem(itemId, newRackId, userId);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'MOVE_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item,
        originalRack: result.originalRack,
        newRack: result.newRack
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'MOVE_ERROR',
        message: 'Failed to move item between racks',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * DELETE /assignments/:itemId
 * Alternative endpoint: Remove item from rack using URL parameter
 */
router.delete('/:itemId', authenticate, async (req, res) => {
  try {
    const { itemId } = req.params;
    const userId = req.user.id;

    const result = await rackService.removeItemFromRack(itemId, userId);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'REMOVAL_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        item: result.item,
        rack: result.rack
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'REMOVAL_ERROR',
        message: 'Failed to remove item from rack',
        timestamp: new Date().toISOString()
      }
    });
  }
});

module.exports = router;