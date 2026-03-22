const csv = require('csv-parser');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const Item = require('../models/Item');
const Rack = require('../models/Rack');
const User = require('../models/User');
const auditService = require('./auditService');

class DataProcessorService {
  constructor() {
    this.importResults = {
      successful: 0,
      failed: 0,
      errors: [],
      duplicates: 0
    };
  }

  /**
   * Import items from CSV file
   * @param {Buffer} fileBuffer - CSV file buffer
   * @param {string} userId - ID of user performing import
   * @param {Object} request - Express request object for audit logging
   * @param {string} filename - Original filename
   * @returns {Object} Import summary
   */
  async importFromCSV(fileBuffer, userId, request = null, filename = 'unknown.csv') {
    const startTime = Date.now();
    
    return new Promise((resolve, reject) => {
      const results = [];
      
      // Create readable stream from buffer
      const stream = Readable.from(fileBuffer.toString());
      
      stream
        .pipe(csv({
          mapHeaders: ({ header }) => header.trim().toLowerCase()
        }))
        .on('data', (data) => {
          results.push(data);
        })
        .on('end', async () => {
          try {
            const summary = await this.processImportData(results, userId, 'CSV');
            
            // Log import operation
            if (request) {
              await auditService.logDataProcessing(
                'import',
                userId,
                request,
                {
                  ...summary,
                  filename,
                  format: 'CSV'
                },
                Date.now() - startTime
              );
            }
            
            resolve(summary);
          } catch (error) {
            // Log failed import
            if (request) {
              await auditService.logDataProcessing(
                'import',
                userId,
                request,
                {
                  success: false,
                  processed: 0,
                  failed: results.length,
                  errors: [error.message],
                  filename,
                  format: 'CSV'
                },
                Date.now() - startTime
              );
            }
            
            reject(error);
          }
        })
        .on('error', async (error) => {
          // Log parsing error
          if (request) {
            await auditService.logDataProcessing(
              'import',
              userId,
              request,
              {
                success: false,
                processed: 0,
                failed: 0,
                errors: [`CSV parsing error: ${error.message}`],
                filename,
                format: 'CSV'
              },
              Date.now() - startTime
            );
          }
          
          reject(new Error(`CSV parsing error: ${error.message}`));
        });
    });
  }

  /**
   * Import items from JSON file
   * @param {Buffer} fileBuffer - JSON file buffer
   * @param {string} userId - ID of user performing import
   * @param {Object} request - Express request object for audit logging
   * @param {string} filename - Original filename
   * @returns {Object} Import summary
   */
  async importFromJSON(fileBuffer, userId, request = null, filename = 'unknown.json') {
    const startTime = Date.now();
    
    try {
      const jsonData = JSON.parse(fileBuffer.toString());
      
      // Handle both array and single object
      const dataArray = Array.isArray(jsonData) ? jsonData : [jsonData];
      
      const summary = await this.processImportData(dataArray, userId, 'JSON');
      
      // Log import operation
      if (request) {
        await auditService.logDataProcessing(
          'import',
          userId,
          request,
          {
            ...summary,
            filename,
            format: 'JSON'
          },
          Date.now() - startTime
        );
      }
      
      return summary;
    } catch (error) {
      // Log failed import
      if (request) {
        await auditService.logDataProcessing(
          'import',
          userId,
          request,
          {
            success: false,
            processed: 0,
            failed: 0,
            errors: [`JSON parsing error: ${error.message}`],
            filename,
            format: 'JSON'
          },
          Date.now() - startTime
        );
      }
      
      throw new Error(`JSON parsing error: ${error.message}`);
    }
  }

  /**
   * Process and validate import data
   * @param {Array} dataArray - Array of item data
   * @param {string} userId - ID of user performing import
   * @param {string} format - File format (CSV/JSON)
   * @returns {Object} Import summary
   */
  async processImportData(dataArray, userId, format) {
    this.resetImportResults();
    
    // Validate user exists
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('Invalid user ID for import operation');
    }

    for (let i = 0; i < dataArray.length; i++) {
      const rowData = dataArray[i];
      const rowNumber = i + 1;
      
      try {
        const validatedData = await this.validateImportData(rowData, rowNumber);
        
        if (validatedData) {
          // Check for duplicates
          const existingItem = await Item.findOne({ itemId: validatedData.itemId });
          
          if (existingItem) {
            this.importResults.duplicates++;
            this.importResults.errors.push({
              row: rowNumber,
              error: `Duplicate item ID: ${validatedData.itemId}`,
              data: rowData
            });
            continue;
          }

          // Create new item
          validatedData.createdBy = userId;
          const newItem = new Item(validatedData);
          await newItem.save();
          
          this.importResults.successful++;
        }
      } catch (error) {
        this.importResults.failed++;
        this.importResults.errors.push({
          row: rowNumber,
          error: error.message,
          data: rowData
        });
      }
    }

    return {
      format,
      totalProcessed: dataArray.length,
      successful: this.importResults.successful,
      failed: this.importResults.failed,
      duplicates: this.importResults.duplicates,
      errors: this.importResults.errors,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Validate individual item data for import
   * @param {Object} data - Raw item data
   * @param {number} rowNumber - Row number for error reporting
   * @returns {Object|null} Validated item data or null if invalid
   */
  async validateImportData(data, rowNumber) {
    const errors = [];
    
    // Map common field variations
    const fieldMapping = {
      'item_id': 'itemId',
      'itemid': 'itemId',
      'id': 'itemId',
      'item_name': 'name',
      'itemname': 'name',
      'product_name': 'name',
      'desc': 'description',
      'qty': 'quantity',
      'amount': 'quantity',
      'count': 'quantity',
      'rack_id': 'rackId',
      'rackid': 'rackId',
      'rack_number': 'rackNumber',
      'racknumber': 'rackNumber',
      'rack': 'rackNumber'
    };

    // Normalize field names
    const normalizedData = {};
    Object.keys(data).forEach(key => {
      const normalizedKey = fieldMapping[key.toLowerCase()] || key;
      normalizedData[normalizedKey] = data[key];
    });

    // Required fields validation
    if (!normalizedData.name || normalizedData.name.toString().trim() === '') {
      errors.push('Name is required');
    }

    if (!normalizedData.quantity && normalizedData.quantity !== 0) {
      errors.push('Quantity is required');
    }

    // Validate quantity is a number
    const quantity = parseInt(normalizedData.quantity);
    if (isNaN(quantity) || quantity < 0) {
      errors.push('Quantity must be a non-negative number');
    }

    // Validate itemId format if provided
    if (normalizedData.itemId) {
      const itemIdRegex = /^[A-Z0-9-_]+$/;
      if (!itemIdRegex.test(normalizedData.itemId.toString().toUpperCase())) {
        errors.push('Item ID can only contain uppercase letters, numbers, hyphens, and underscores');
      }
    }

    // Handle rack assignment
    let rackId = null;
    if (normalizedData.rackNumber || normalizedData.rackId) {
      try {
        let rack;
        if (normalizedData.rackNumber) {
          rack = await Rack.findOne({ rackNumber: normalizedData.rackNumber.toString().toUpperCase() });
        } else if (normalizedData.rackId) {
          rack = await Rack.findById(normalizedData.rackId);
        }
        
        if (rack) {
          rackId = rack._id;
        } else {
          errors.push(`Rack not found: ${normalizedData.rackNumber || normalizedData.rackId}`);
        }
      } catch (error) {
        errors.push(`Invalid rack reference: ${error.message}`);
      }
    }

    if (errors.length > 0) {
      throw new Error(`Row ${rowNumber} validation errors: ${errors.join(', ')}`);
    }

    // Return validated data
    return {
      itemId: normalizedData.itemId ? normalizedData.itemId.toString().toUpperCase() : undefined,
      name: normalizedData.name.toString().trim(),
      description: normalizedData.description ? normalizedData.description.toString().trim() : '',
      quantity: quantity,
      category: normalizedData.category ? normalizedData.category.toString().trim() : 'General',
      rackId: rackId,
      metadata: {
        weight: normalizedData.weight ? parseFloat(normalizedData.weight) : null,
        dimensions: {
          length: normalizedData.length ? parseFloat(normalizedData.length) : null,
          width: normalizedData.width ? parseFloat(normalizedData.width) : null,
          height: normalizedData.height ? parseFloat(normalizedData.height) : null
        },
        value: normalizedData.value ? parseFloat(normalizedData.value) : null
      }
    };
  }

  /**
   * Export items to CSV format
   * @param {Object} criteria - Export criteria and filters
   * @param {string} userId - ID of user performing export
   * @param {Object} request - Express request object for audit logging
   * @returns {Object} Export result with file path and metadata
   */
  async exportToCSV(criteria = {}, userId = null, request = null) {
    const startTime = Date.now();
    
    try {
      const items = await this.getItemsForExport(criteria);
      
      if (items.length === 0) {
        throw new Error('No items found matching the export criteria');
      }

      const csvData = this.convertItemsToCSV(items);
      const fileName = this.generateExportFileName('csv', criteria);
      const filePath = path.join('uploads', fileName);
      
      // Ensure uploads directory exists
      if (!fs.existsSync('uploads')) {
        fs.mkdirSync('uploads', { recursive: true });
      }
      
      fs.writeFileSync(filePath, csvData);
      
      const result = {
        success: true,
        fileName,
        filePath,
        format: 'CSV',
        itemCount: items.length,
        fileSize: fs.statSync(filePath).size,
        timestamp: new Date().toISOString(),
        criteria: criteria
      };

      // Log export operation
      if (request && userId) {
        await auditService.logDataProcessing(
          'export',
          userId,
          request,
          {
            success: true,
            processed: items.length,
            failed: 0,
            filename: fileName,
            format: 'CSV'
          },
          Date.now() - startTime
        );
      }
      
      return result;
    } catch (error) {
      // Log failed export
      if (request && userId) {
        await auditService.logDataProcessing(
          'export',
          userId,
          request,
          {
            success: false,
            processed: 0,
            failed: 0,
            errors: [error.message],
            filename: 'export_failed.csv',
            format: 'CSV'
          },
          Date.now() - startTime
        );
      }
      
      throw new Error(`CSV export failed: ${error.message}`);
    }
  }

  /**
   * Export items to JSON format
   * @param {Object} criteria - Export criteria and filters
   * @param {string} userId - ID of user performing export
   * @param {Object} request - Express request object for audit logging
   * @returns {Object} Export result with file path and metadata
   */
  async exportToJSON(criteria = {}, userId = null, request = null) {
    const startTime = Date.now();
    
    try {
      const items = await this.getItemsForExport(criteria);
      
      if (items.length === 0) {
        throw new Error('No items found matching the export criteria');
      }

      const jsonData = this.convertItemsToJSON(items);
      const fileName = this.generateExportFileName('json', criteria);
      const filePath = path.join('uploads', fileName);
      
      // Ensure uploads directory exists
      if (!fs.existsSync('uploads')) {
        fs.mkdirSync('uploads', { recursive: true });
      }
      
      fs.writeFileSync(filePath, JSON.stringify(jsonData, null, 2));
      
      const result = {
        success: true,
        fileName,
        filePath,
        format: 'JSON',
        itemCount: items.length,
        fileSize: fs.statSync(filePath).size,
        timestamp: new Date().toISOString(),
        criteria: criteria
      };

      // Log export operation
      if (request && userId) {
        await auditService.logDataProcessing(
          'export',
          userId,
          request,
          {
            success: true,
            processed: items.length,
            failed: 0,
            filename: fileName,
            format: 'JSON'
          },
          Date.now() - startTime
        );
      }
      
      return result;
    } catch (error) {
      // Log failed export
      if (request && userId) {
        await auditService.logDataProcessing(
          'export',
          userId,
          request,
          {
            success: false,
            processed: 0,
            failed: 0,
            errors: [error.message],
            filename: 'export_failed.json',
            format: 'JSON'
          },
          Date.now() - startTime
        );
      }
      
      throw new Error(`JSON export failed: ${error.message}`);
    }
  }

  /**
   * Get items for export based on criteria
   * @param {Object} criteria - Filter criteria
   * @returns {Array} Array of items
   */
  async getItemsForExport(criteria) {
    const query = {};
    
    // Apply filters
    if (criteria.category) {
      query.category = criteria.category;
    }
    
    if (criteria.rackId) {
      query.rackId = criteria.rackId;
    }
    
    if (criteria.rackNumber) {
      const rack = await Rack.findOne({ rackNumber: criteria.rackNumber });
      if (rack) {
        query.rackId = rack._id;
      }
    }
    
    if (criteria.minQuantity !== undefined) {
      query.quantity = { ...query.quantity, $gte: parseInt(criteria.minQuantity) };
    }
    
    if (criteria.maxQuantity !== undefined) {
      query.quantity = { ...query.quantity, $lte: parseInt(criteria.maxQuantity) };
    }
    
    if (criteria.dateFrom) {
      query.createdAt = { ...query.createdAt, $gte: new Date(criteria.dateFrom) };
    }
    
    if (criteria.dateTo) {
      query.createdAt = { ...query.createdAt, $lte: new Date(criteria.dateTo) };
    }
    
    if (criteria.searchTerm) {
      query.$or = [
        { itemId: { $regex: criteria.searchTerm, $options: 'i' } },
        { name: { $regex: criteria.searchTerm, $options: 'i' } },
        { description: { $regex: criteria.searchTerm, $options: 'i' } }
      ];
    }

    return await Item.find(query)
      .populate('rackId', 'rackNumber location zone')
      .populate('createdBy', 'username email')
      .sort({ createdAt: -1 });
  }

  /**
   * Convert items array to CSV format
   * @param {Array} items - Array of item documents
   * @returns {string} CSV formatted string
   */
  convertItemsToCSV(items) {
    const headers = [
      'Item ID',
      'Name',
      'Description',
      'Quantity',
      'Category',
      'Rack Number',
      'Rack Location',
      'Rack Zone',
      'Weight',
      'Length',
      'Width',
      'Height',
      'Value',
      'Created By',
      'Created At',
      'Updated At'
    ];
    
    const csvRows = [headers.join(',')];
    
    items.forEach(item => {
      const row = [
        this.escapeCsvValue(item.itemId || ''),
        this.escapeCsvValue(item.name || ''),
        this.escapeCsvValue(item.description || ''),
        item.quantity || 0,
        this.escapeCsvValue(item.category || ''),
        this.escapeCsvValue(item.rackId?.rackNumber || ''),
        this.escapeCsvValue(item.rackId?.location || ''),
        this.escapeCsvValue(item.rackId?.zone || ''),
        item.metadata?.weight || '',
        item.metadata?.dimensions?.length || '',
        item.metadata?.dimensions?.width || '',
        item.metadata?.dimensions?.height || '',
        item.metadata?.value || '',
        this.escapeCsvValue(item.createdBy?.username || ''),
        item.createdAt ? item.createdAt.toISOString() : '',
        item.updatedAt ? item.updatedAt.toISOString() : ''
      ];
      csvRows.push(row.join(','));
    });
    
    return csvRows.join('\n');
  }

  /**
   * Convert items array to JSON format
   * @param {Array} items - Array of item documents
   * @returns {Object} JSON formatted object
   */
  convertItemsToJSON(items) {
    return {
      exportInfo: {
        timestamp: new Date().toISOString(),
        totalItems: items.length,
        format: 'JSON'
      },
      items: items.map(item => ({
        itemId: item.itemId,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        category: item.category,
        rack: item.rackId ? {
          rackNumber: item.rackId.rackNumber,
          location: item.rackId.location,
          zone: item.rackId.zone
        } : null,
        metadata: {
          weight: item.metadata?.weight,
          dimensions: {
            length: item.metadata?.dimensions?.length,
            width: item.metadata?.dimensions?.width,
            height: item.metadata?.dimensions?.height
          },
          value: item.metadata?.value
        },
        createdBy: item.createdBy ? {
          username: item.createdBy.username,
          email: item.createdBy.email
        } : null,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt
      }))
    };
  }

  /**
   * Escape CSV values to handle commas, quotes, and newlines
   * @param {string} value - Value to escape
   * @returns {string} Escaped value
   */
  escapeCsvValue(value) {
    if (typeof value !== 'string') {
      return value;
    }
    
    // If value contains comma, quote, or newline, wrap in quotes and escape internal quotes
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    
    return value;
  }

  /**
   * Generate export file name
   * @param {string} format - File format (csv/json)
   * @param {Object} criteria - Export criteria
   * @returns {string} Generated file name
   */
  generateExportFileName(format, criteria) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    let baseName = `inventory-export-${timestamp}`;
    
    if (criteria.category) {
      baseName += `-${criteria.category.toLowerCase().replace(/\s+/g, '-')}`;
    }
    
    if (criteria.rackNumber) {
      baseName += `-rack-${criteria.rackNumber.toLowerCase()}`;
    }
    
    return `${baseName}.${format}`;
  }

  /**
   * Validate export data integrity
   * @param {Array} items - Items to validate
   * @returns {Object} Validation result
   */
  validateExportData(items) {
    const validation = {
      isValid: true,
      errors: [],
      warnings: [],
      itemCount: items.length
    };
    
    items.forEach((item, index) => {
      // Check required fields
      if (!item.name) {
        validation.errors.push(`Item ${index + 1}: Missing name`);
        validation.isValid = false;
      }
      
      if (item.quantity === undefined || item.quantity === null) {
        validation.errors.push(`Item ${index + 1}: Missing quantity`);
        validation.isValid = false;
      }
      
      // Check data consistency
      if (item.quantity < 0) {
        validation.warnings.push(`Item ${index + 1}: Negative quantity (${item.quantity})`);
      }
      
      if (item.rackId && !item.rackId.rackNumber) {
        validation.warnings.push(`Item ${index + 1}: Rack reference exists but rack number is missing`);
      }
    });
    
    return validation;
  }

  /**
   * Get export statistics
   * @param {Object} criteria - Export criteria
   * @returns {Object} Export statistics
   */
  async getExportStatistics(criteria = {}) {
    const items = await this.getItemsForExport(criteria);
    
    const stats = {
      totalItems: items.length,
      categories: {},
      racks: {},
      totalQuantity: 0,
      averageQuantity: 0,
      dateRange: {
        earliest: null,
        latest: null
      }
    };
    
    items.forEach(item => {
      // Category statistics
      stats.categories[item.category] = (stats.categories[item.category] || 0) + 1;
      
      // Rack statistics
      if (item.rackId) {
        const rackNumber = item.rackId.rackNumber;
        stats.racks[rackNumber] = (stats.racks[rackNumber] || 0) + 1;
      }
      
      // Quantity statistics
      stats.totalQuantity += item.quantity;
      
      // Date range
      if (!stats.dateRange.earliest || item.createdAt < stats.dateRange.earliest) {
        stats.dateRange.earliest = item.createdAt;
      }
      if (!stats.dateRange.latest || item.createdAt > stats.dateRange.latest) {
        stats.dateRange.latest = item.createdAt;
      }
    });
    
    stats.averageQuantity = items.length > 0 ? Math.round(stats.totalQuantity / items.length * 100) / 100 : 0;
    
    return stats;
  }

  /**
   * Reset import results for new operation
   */
  resetImportResults() {
    this.importResults = {
      successful: 0,
      failed: 0,
      errors: [],
      duplicates: 0
    };
  }
}

module.exports = new DataProcessorService();