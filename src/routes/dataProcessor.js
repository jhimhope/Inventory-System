const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticate } = require('../middleware/auth');
const dataProcessorService = require('../services/dataProcessorService');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.csv', '.json'];
    const fileExt = path.extname(file.originalname).toLowerCase();
    
    if (allowedTypes.includes(fileExt)) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV and JSON files are allowed'), false);
    }
  }
});

// Progress tracking for large operations
const operationProgress = new Map();

/**
 * @route POST /import
 * @desc Import data from file (simplified for frontend)
 * @access Private
 */
router.post('/', authenticate, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { message: 'No file uploaded' }
      });
    }

    const format = req.body.format || 'csv';
    let result;

    if (format === 'csv') {
      result = await dataProcessorService.importFromCSV(
        req.file.buffer, 
        req.user.id, 
        req, 
        req.file.originalname
      );
    } else if (format === 'json') {
      result = await dataProcessorService.importFromJSON(
        req.file.buffer, 
        req.user.id, 
        req, 
        req.file.originalname
      );
    } else {
      return res.status(400).json({
        success: false,
        error: { message: 'Unsupported format. Use csv or json.' }
      });
    }

    res.status(200).json({
      success: true,
      data: {
        imported: result.imported || result.successful || 0,
        failed: result.failed || result.errors?.length || 0,
        summary: result
      }
    });

  } catch (error) {
    console.error('Import error:', error);
    
    res.status(400).json({
      success: false,
      error: { message: error.message }
    });
  }
});

/**
 * @route POST /export (but handle as GET too)
 * @desc Export data (simplified for frontend)
 * @access Private
 */
router.post('/', authenticate, async (req, res) => {
  try {
    const format = req.body.format || 'csv';
    const fields = req.body.fields || ['name', 'description', 'quantity', 'category'];
    const criteria = req.body.filters || {};

    let result;
    let contentType;
    let filename;

    if (format === 'csv') {
      result = await dataProcessorService.exportToCSV(criteria, req.user.id, req);
      contentType = 'text/csv';
      filename = 'inventory-export.csv';
    } else if (format === 'json') {
      result = await dataProcessorService.exportToJSON(criteria, req.user.id, req);
      contentType = 'application/json';
      filename = 'inventory-export.json';
    } else {
      return res.status(400).json({
        success: false,
        error: { message: 'Unsupported format. Use csv or json.' }
      });
    }

    // Return the data directly for download
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    
    if (typeof result.data === 'string') {
      res.send(result.data);
    } else {
      res.send(JSON.stringify(result.data, null, 2));
    }

  } catch (error) {
    console.error('Export error:', error);
    
    res.status(400).json({
      success: false,
      error: { message: error.message }
    });
  }
});

/**
 * @route POST /api/data/import/csv
 * @desc Import items from CSV file
 * @access Private
 */
router.post('/import/csv', authenticate, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded'
      });
    }

    const operationId = `import_${Date.now()}_${req.user.id}`;
    
    // Initialize progress tracking
    operationProgress.set(operationId, {
      status: 'processing',
      progress: 0,
      message: 'Starting CSV import...'
    });

    // Update progress
    operationProgress.set(operationId, {
      status: 'processing',
      progress: 25,
      message: 'Parsing CSV file...'
    });

    const result = await dataProcessorService.importFromCSV(
      req.file.buffer, 
      req.user.id, 
      req, 
      req.file.originalname
    );
    
    // Update progress
    operationProgress.set(operationId, {
      status: 'completed',
      progress: 100,
      message: 'Import completed successfully'
    });

    res.status(200).json({
      success: true,
      operationId,
      data: result
    });

    // Clean up progress after 5 minutes
    setTimeout(() => {
      operationProgress.delete(operationId);
    }, 5 * 60 * 1000);

  } catch (error) {
    console.error('CSV import error:', error);
    
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * @route POST /api/data/import/json
 * @desc Import items from JSON file
 * @access Private
 */
router.post('/import/json', authenticate, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded'
      });
    }

    const operationId = `import_${Date.now()}_${req.user.id}`;
    
    // Initialize progress tracking
    operationProgress.set(operationId, {
      status: 'processing',
      progress: 0,
      message: 'Starting JSON import...'
    });

    // Update progress
    operationProgress.set(operationId, {
      status: 'processing',
      progress: 25,
      message: 'Parsing JSON file...'
    });

    const result = await dataProcessorService.importFromJSON(
      req.file.buffer, 
      req.user.id, 
      req, 
      req.file.originalname
    );
    
    // Update progress
    operationProgress.set(operationId, {
      status: 'completed',
      progress: 100,
      message: 'Import completed successfully'
    });

    res.status(200).json({
      success: true,
      operationId,
      data: result
    });

    // Clean up progress after 5 minutes
    setTimeout(() => {
      operationProgress.delete(operationId);
    }, 5 * 60 * 1000);

  } catch (error) {
    console.error('JSON import error:', error);
    
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * @route GET /api/data/export/csv
 * @desc Export items to CSV file
 * @access Private
 */
router.get('/export/csv', authenticate, async (req, res) => {
  try {
    const criteria = {
      category: req.query.category,
      rackId: req.query.rackId,
      rackNumber: req.query.rackNumber,
      minQuantity: req.query.minQuantity,
      maxQuantity: req.query.maxQuantity,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      searchTerm: req.query.searchTerm
    };

    // Remove undefined values
    Object.keys(criteria).forEach(key => {
      if (criteria[key] === undefined) {
        delete criteria[key];
      }
    });

    const operationId = `export_${Date.now()}_${req.user.id}`;
    
    // Initialize progress tracking
    operationProgress.set(operationId, {
      status: 'processing',
      progress: 0,
      message: 'Starting CSV export...'
    });

    const result = await dataProcessorService.exportToCSV(criteria, req.user.id, req);
    
    // Update progress
    operationProgress.set(operationId, {
      status: 'completed',
      progress: 100,
      message: 'Export completed successfully'
    });

    res.status(200).json({
      success: true,
      operationId,
      data: result
    });

    // Clean up progress after 5 minutes
    setTimeout(() => {
      operationProgress.delete(operationId);
    }, 5 * 60 * 1000);

  } catch (error) {
    console.error('CSV export error:', error);
    
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * @route GET /api/data/export/json
 * @desc Export items to JSON file
 * @access Private
 */
router.get('/export/json', authenticate, async (req, res) => {
  try {
    const criteria = {
      category: req.query.category,
      rackId: req.query.rackId,
      rackNumber: req.query.rackNumber,
      minQuantity: req.query.minQuantity,
      maxQuantity: req.query.maxQuantity,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      searchTerm: req.query.searchTerm
    };

    // Remove undefined values
    Object.keys(criteria).forEach(key => {
      if (criteria[key] === undefined) {
        delete criteria[key];
      }
    });

    const operationId = `export_${Date.now()}_${req.user.id}`;
    
    // Initialize progress tracking
    operationProgress.set(operationId, {
      status: 'processing',
      progress: 0,
      message: 'Starting JSON export...'
    });

    const result = await dataProcessorService.exportToJSON(criteria, req.user.id, req);
    
    // Update progress
    operationProgress.set(operationId, {
      status: 'completed',
      progress: 100,
      message: 'Export completed successfully'
    });

    res.status(200).json({
      success: true,
      operationId,
      data: result
    });

    // Clean up progress after 5 minutes
    setTimeout(() => {
      operationProgress.delete(operationId);
    }, 5 * 60 * 1000);

  } catch (error) {
    console.error('JSON export error:', error);
    
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * @route GET /api/data/download/:fileName
 * @desc Download exported file
 * @access Private
 */
router.get('/download/:fileName', authenticate, (req, res) => {
  try {
    const fileName = req.params.fileName;
    const filePath = path.join('uploads', fileName);
    
    // Security check - ensure file is in uploads directory
    const resolvedPath = path.resolve(filePath);
    const uploadsPath = path.resolve('uploads');
    
    if (!resolvedPath.startsWith(uploadsPath)) {
      return res.status(403).json({
        success: false,
        error: 'Access denied'
      });
    }
    
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        error: 'File not found'
      });
    }
    
    // Set appropriate headers
    const fileExt = path.extname(fileName).toLowerCase();
    let contentType = 'application/octet-stream';
    
    if (fileExt === '.csv') {
      contentType = 'text/csv';
    } else if (fileExt === '.json') {
      contentType = 'application/json';
    }
    
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    
    // Stream the file
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
    
    // Clean up file after download (optional)
    fileStream.on('end', () => {
      // Optionally delete the file after a delay
      setTimeout(() => {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }, 60000); // Delete after 1 minute
    });
    
  } catch (error) {
    console.error('File download error:', error);
    
    res.status(500).json({
      success: false,
      error: 'Download failed'
    });
  }
});

/**
 * @route GET /api/data/progress/:operationId
 * @desc Get operation progress
 * @access Private
 */
router.get('/progress/:operationId', authenticate, (req, res) => {
  try {
    const operationId = req.params.operationId;
    const progress = operationProgress.get(operationId);
    
    if (!progress) {
      return res.status(404).json({
        success: false,
        error: 'Operation not found'
      });
    }
    
    res.status(200).json({
      success: true,
      data: progress
    });
    
  } catch (error) {
    console.error('Progress check error:', error);
    
    res.status(500).json({
      success: false,
      error: 'Failed to get progress'
    });
  }
});

/**
 * @route GET /api/data/export/statistics
 * @desc Get export statistics for given criteria
 * @access Private
 */
router.get('/export/statistics', authenticate, async (req, res) => {
  try {
    const criteria = {
      category: req.query.category,
      rackId: req.query.rackId,
      rackNumber: req.query.rackNumber,
      minQuantity: req.query.minQuantity,
      maxQuantity: req.query.maxQuantity,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      searchTerm: req.query.searchTerm
    };

    // Remove undefined values
    Object.keys(criteria).forEach(key => {
      if (criteria[key] === undefined) {
        delete criteria[key];
      }
    });

    const statistics = await dataProcessorService.getExportStatistics(criteria);
    
    res.status(200).json({
      success: true,
      data: statistics
    });
    
  } catch (error) {
    console.error('Statistics error:', error);
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Error handling middleware for multer
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        error: 'File too large. Maximum size is 10MB.'
      });
    }
  }
  
  if (error.message === 'Only CSV and JSON files are allowed') {
    return res.status(400).json({
      success: false,
      error: error.message
    });
  }
  
  next(error);
});

module.exports = router;