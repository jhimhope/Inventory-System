const express = require('express');
const reportService = require('../services/reportService');
const { authenticate, validateFields } = require('../middleware/auth');
const path = require('path');
const fs = require('fs');

const router = express.Router();

/**
 * POST /reports/inventory
 * Generate comprehensive inventory report with filtering
 */
router.post('/inventory', authenticate, async (req, res) => {
  try {
    const filters = req.body;
    const userId = req.user.id;

    const result = await reportService.generateInventoryReport(filters, userId, req);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'REPORT_GENERATION_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Inventory report generated successfully',
      data: result.report,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'REPORT_GENERATION_ERROR',
        message: 'Failed to generate inventory report',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /reports/rack/:rackId
 * Generate location-specific rack report
 */
router.post('/rack/:rackId', authenticate, async (req, res) => {
  try {
    const { rackId } = req.params;
    const options = req.body;
    const userId = req.user.id;

    const result = await reportService.generateRackReport(rackId, options, userId, req);

    if (!result.success) {
      const statusCode = result.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_REPORT_ERROR',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Rack report generated successfully',
      data: result.report,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'RACK_REPORT_ERROR',
        message: 'Failed to generate rack report',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /reports/inventory/pdf
 * Generate and download inventory report as PDF
 */
router.post('/inventory/pdf', authenticate, async (req, res) => {
  try {
    const { filters = {}, pdfOptions = {} } = req.body;
    const userId = req.user.id;

    // Generate the report data first
    const reportResult = await reportService.generateInventoryReport(filters, userId, req);

    if (!reportResult.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'REPORT_GENERATION_ERROR',
          message: reportResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Export to PDF
    const pdfResult = await reportService.exportReportToPDF(reportResult, pdfOptions);

    if (!pdfResult.success) {
      return res.status(500).json({
        success: false,
        error: {
          code: 'PDF_EXPORT_ERROR',
          message: pdfResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Set headers for file download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${pdfResult.pdf.filename}"`);

    // Stream the PDF file
    const filePath = pdfResult.pdf.filePath;
    const fileStream = fs.createReadStream(filePath);
    
    fileStream.on('error', (error) => {
      res.status(500).json({
        success: false,
        error: {
          code: 'FILE_READ_ERROR',
          message: 'Failed to read PDF file',
          timestamp: new Date().toISOString()
        }
      });
    });

    fileStream.pipe(res);

    // Clean up file after sending (optional - you might want to keep files)
    fileStream.on('end', () => {
      // Optionally delete the file after sending
      // fs.unlink(filePath, (err) => {
      //   if (err) console.error('Failed to delete temporary PDF file:', err);
      // });
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'PDF_GENERATION_ERROR',
        message: 'Failed to generate PDF report',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /reports/rack/:rackId/pdf
 * Generate and download rack report as PDF
 */
router.post('/rack/:rackId/pdf', authenticate, async (req, res) => {
  try {
    const { rackId } = req.params;
    const { options = {}, pdfOptions = {} } = req.body;
    const userId = req.user.id;

    // Generate the report data first
    const reportResult = await reportService.generateRackReport(rackId, options, userId, req);

    if (!reportResult.success) {
      const statusCode = reportResult.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_REPORT_ERROR',
          message: reportResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Export to PDF
    const pdfResult = await reportService.exportReportToPDF(reportResult, pdfOptions);

    if (!pdfResult.success) {
      return res.status(500).json({
        success: false,
        error: {
          code: 'PDF_EXPORT_ERROR',
          message: pdfResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Set headers for file download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${pdfResult.pdf.filename}"`);

    // Stream the PDF file
    const filePath = pdfResult.pdf.filePath;
    const fileStream = fs.createReadStream(filePath);
    
    fileStream.on('error', (error) => {
      res.status(500).json({
        success: false,
        error: {
          code: 'FILE_READ_ERROR',
          message: 'Failed to read PDF file',
          timestamp: new Date().toISOString()
        }
      });
    });

    fileStream.pipe(res);

    // Clean up file after sending (optional)
    fileStream.on('end', () => {
      // Optionally delete the file after sending
      // fs.unlink(filePath, (err) => {
      //   if (err) console.error('Failed to delete temporary PDF file:', err);
      // });
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'PDF_GENERATION_ERROR',
        message: 'Failed to generate PDF report',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /reports/inventory/print
 * Format inventory report for print-ready output
 */
router.post('/inventory/print', authenticate, async (req, res) => {
  try {
    const { filters = {}, printOptions = {} } = req.body;
    const userId = req.user.id;

    // Generate the report data first
    const reportResult = await reportService.generateInventoryReport(filters, userId, req);

    if (!reportResult.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'REPORT_GENERATION_ERROR',
          message: reportResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Format for print
    const printResult = reportService.formatReportForPrint(reportResult, printOptions);

    if (!printResult.success) {
      return res.status(500).json({
        success: false,
        error: {
          code: 'PRINT_FORMAT_ERROR',
          message: printResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Report formatted for printing successfully',
      data: printResult.printReport,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'PRINT_FORMAT_ERROR',
        message: 'Failed to format report for printing',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * POST /reports/rack/:rackId/print
 * Format rack report for print-ready output
 */
router.post('/rack/:rackId/print', authenticate, async (req, res) => {
  try {
    const { rackId } = req.params;
    const { options = {}, printOptions = {} } = req.body;
    const userId = req.user.id;

    // Generate the report data first
    const reportResult = await reportService.generateRackReport(rackId, options, userId, req);

    if (!reportResult.success) {
      const statusCode = reportResult.error.includes('not found') ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'RACK_REPORT_ERROR',
          message: reportResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Format for print
    const printResult = reportService.formatReportForPrint(reportResult, printOptions);

    if (!printResult.success) {
      return res.status(500).json({
        success: false,
        error: {
          code: 'PRINT_FORMAT_ERROR',
          message: printResult.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Rack report formatted for printing successfully',
      data: printResult.printReport,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'PRINT_FORMAT_ERROR',
        message: 'Failed to format rack report for printing',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /reports/filters
 * Get available filter options for reports
 */
router.get('/filters', authenticate, async (req, res) => {
  try {
    // This endpoint provides metadata about available filter options
    // to help frontend applications build filter UIs

    const filterOptions = {
      sortBy: [
        { value: 'name', label: 'Name' },
        { value: 'quantity', label: 'Quantity' },
        { value: 'category', label: 'Category' },
        { value: 'createdAt', label: 'Created Date' },
        { value: 'rack', label: 'Rack Number' }
      ],
      sortOrder: [
        { value: 'asc', label: 'Ascending' },
        { value: 'desc', label: 'Descending' }
      ],
      pageSize: [
        { value: 'A4', label: 'A4' },
        { value: 'Letter', label: 'Letter' },
        { value: 'Legal', label: 'Legal' }
      ],
      orientation: [
        { value: 'portrait', label: 'Portrait' },
        { value: 'landscape', label: 'Landscape' }
      ],
      examples: {
        inventoryFilters: {
          category: 'Electronics',
          zone: 'Warehouse A',
          minQuantity: 10,
          maxQuantity: 100,
          lowStockThreshold: 5,
          includeInactive: false,
          dateFrom: '2024-01-01',
          dateTo: '2024-12-31',
          sortBy: 'name',
          sortOrder: 'asc'
        },
        rackOptions: {
          includeItemDetails: true,
          includeHistory: false,
          sortBy: 'name',
          sortOrder: 'asc'
        },
        pdfOptions: {
          filename: 'custom_report.pdf',
          pageSize: 'A4',
          orientation: 'portrait',
          includeCharts: false
        },
        printOptions: {
          includeHeader: true,
          includeFooter: true,
          pageSize: 'A4',
          orientation: 'portrait',
          fontSize: 10,
          includeTimestamp: true,
          companyName: 'Your Company Name'
        }
      }
    };

    res.status(200).json({
      success: true,
      message: 'Filter options retrieved successfully',
      data: filterOptions,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'FILTER_OPTIONS_ERROR',
        message: 'Failed to retrieve filter options',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /reports/files
 * List generated report files
 */
router.get('/files', authenticate, async (req, res) => {
  try {
    const reportsDir = path.join(process.cwd(), 'reports');
    
    // Check if reports directory exists
    if (!fs.existsSync(reportsDir)) {
      return res.status(200).json({
        success: true,
        message: 'No report files found',
        data: {
          files: []
        },
        timestamp: new Date().toISOString()
      });
    }

    // Read directory contents
    const files = fs.readdirSync(reportsDir)
      .filter(file => file.endsWith('.pdf'))
      .map(file => {
        const filePath = path.join(reportsDir, file);
        const stats = fs.statSync(filePath);
        
        return {
          filename: file,
          size: stats.size,
          createdAt: stats.birthtime,
          modifiedAt: stats.mtime,
          downloadUrl: `/reports/download/${file}`
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt); // Sort by newest first

    res.status(200).json({
      success: true,
      message: 'Report files retrieved successfully',
      data: {
        files,
        totalFiles: files.length,
        totalSize: files.reduce((sum, file) => sum + file.size, 0)
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'FILE_LIST_ERROR',
        message: 'Failed to retrieve report files',
        timestamp: new Date().toISOString()
      }
    });
  }
});

/**
 * GET /reports/download/:filename
 * Download a specific report file
 */
router.get('/download/:filename', authenticate, async (req, res) => {
  try {
    const { filename } = req.params;
    
    // Validate filename (security check)
    if (!filename.endsWith('.pdf') || filename.includes('..') || filename.includes('/')) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_FILENAME',
          message: 'Invalid filename provided',
          timestamp: new Date().toISOString()
        }
      });
    }

    const filePath = path.join(process.cwd(), 'reports', filename);
    
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'FILE_NOT_FOUND',
          message: 'Report file not found',
          timestamp: new Date().toISOString()
        }
      });
    }

    // Set headers for file download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Stream the file
    const fileStream = fs.createReadStream(filePath);
    
    fileStream.on('error', (error) => {
      res.status(500).json({
        success: false,
        error: {
          code: 'FILE_READ_ERROR',
          message: 'Failed to read report file',
          timestamp: new Date().toISOString()
        }
      });
    });

    fileStream.pipe(res);

  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'FILE_DOWNLOAD_ERROR',
        message: 'Failed to download report file',
        timestamp: new Date().toISOString()
      }
    });
  }
});

module.exports = router;