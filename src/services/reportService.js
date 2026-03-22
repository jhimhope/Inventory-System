const mongoose = require('mongoose');
const Item = require('../models/Item');
const Rack = require('../models/Rack');
const auditService = require('./auditService');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

class ReportService {
  /**
   * Generate comprehensive inventory report with filtering
   * @param {Object} filters - Report filters
   * @param {string} userId - ID of user generating the report
   * @returns {Object} Report data
   */
  /**
   * Generate comprehensive inventory report
   * @param {Object} filters - Report filters
   * @param {string} userId - User generating the report
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Report generation result
   */
  async generateInventoryReport(filters = {}, userId, request = null) {
    const startTime = Date.now();
    
    try {
      const {
        category,
        rackId,
        zone,
        minQuantity,
        maxQuantity,
        lowStockThreshold,
        includeInactive = false,
        dateFrom,
        dateTo,
        sortBy = 'name',
        sortOrder = 'asc'
      } = filters;

      // Apply filters to get items
      const filteredData = await this.applyReportFilters({
        category,
        rackId,
        zone,
        minQuantity,
        maxQuantity,
        lowStockThreshold,
        includeInactive,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder
      });

      if (!filteredData.success) {
        await auditService.logAction({
          action: 'export',
          entityType: 'file',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Failed to apply report filters',
          metadata: { reportType: 'inventory', filters }
        });

        return filteredData;
      }

      const { items, racks, summary } = filteredData;

      // Generate report metadata
      const reportMetadata = {
        generatedAt: new Date(),
        generatedBy: userId,
        filters: filters,
        totalItems: items.length,
        totalRacks: racks.length,
        reportType: 'inventory_report'
      };

      // Calculate additional statistics
      const statistics = this._calculateInventoryStatistics(items, racks);

      // Log successful report generation
      await auditService.logAction({
        action: 'export',
        entityType: 'file',
        entityId: null,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          reportType: 'inventory',
          filters,
          itemCount: items.length,
          rackCount: racks.length
        }
      });

      return {
        success: true,
        report: {
          metadata: reportMetadata,
          summary,
          statistics,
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
            createdAt: item.createdAt,
            updatedAt: item.updatedAt
          })),
          racks: racks.map(rack => ({
            rackNumber: rack.rackNumber,
            location: rack.location,
            zone: rack.zone,
            capacity: rack.capacity,
            currentLoad: rack.currentLoad,
            availableCapacity: rack.availableCapacity,
            utilizationPercentage: rack.utilizationPercentage,
            isActive: rack.isActive,
            itemCount: rack.itemCount || 0
          }))
        }
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'export',
        entityType: 'file',
        entityId: null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message,
        metadata: { reportType: 'inventory', filters }
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Generate location-specific rack report
   * @param {string} rackId - Rack ID or rack number
   * @param {Object} options - Report options
   * @param {string} userId - ID of user generating the report
   * @returns {Object} Rack report data
   */
  /**
   * Generate rack-specific report
   * @param {string} rackId - Rack ID or rack number
   * @param {Object} options - Report options
   * @param {string} userId - User generating the report
   * @param {Object} request - Express request object (optional, for audit logging)
   * @returns {Promise<Object>} Report generation result
   */
  async generateRackReport(rackId, options = {}, userId, request = null) {
    const startTime = Date.now();
    
    try {
      const {
        includeItemDetails = true,
        includeHistory = false,
        sortBy = 'name',
        sortOrder = 'asc'
      } = options;

      // Find the rack
      let rack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
      if (!rack && mongoose.Types.ObjectId.isValid(rackId)) {
        rack = await Rack.findById(rackId);
      }

      if (!rack) {
        await auditService.logAction({
          action: 'export',
          entityType: 'file',
          entityId: null,
          userId,
          request,
          success: false,
          duration: Date.now() - startTime,
          errorMessage: 'Rack not found',
          metadata: { reportType: 'rack', attemptedRackId: rackId }
        });

        return {
          success: false,
          error: 'Rack not found'
        };
      }

      // Get items in the rack
      const items = await rack.getContents();

      // Sort items
      const sortedItems = this._sortItems(items, sortBy, sortOrder);

      // Calculate rack statistics
      const rackStatistics = {
        totalItems: items.length,
        totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
        utilizationPercentage: rack.utilizationPercentage,
        availableCapacity: rack.availableCapacity,
        categories: [...new Set(items.map(item => item.category))],
        categoryBreakdown: this._getCategoryBreakdown(items)
      };

      // Get audit history if requested (using auditService instead of direct AuditLog query)
      let auditHistory = [];
      if (includeHistory) {
        auditHistory = await auditService.getEntityHistory('rack', rack._id, 50);
      }

      // Generate report metadata
      const reportMetadata = {
        generatedAt: new Date(),
        generatedBy: userId,
        rackId: rack._id,
        rackNumber: rack.rackNumber,
        reportType: 'rack_report',
        options
      };

      // Log successful report generation
      await auditService.logAction({
        action: 'export',
        entityType: 'file',
        entityId: null,
        userId,
        request,
        success: true,
        duration: Date.now() - startTime,
        changes: {
          reportType: 'rack',
          rackId: rack._id,
          rackNumber: rack.rackNumber,
          itemCount: items.length
        }
      });

      return {
        success: true,
        report: {
          metadata: reportMetadata,
          rack: {
            rackNumber: rack.rackNumber,
            location: rack.location,
            zone: rack.zone,
            capacity: rack.capacity,
            currentLoad: rack.currentLoad,
            availableCapacity: rack.availableCapacity,
            utilizationPercentage: rack.utilizationPercentage,
            isActive: rack.isActive,
            createdAt: rack.createdAt,
            updatedAt: rack.updatedAt
          },
          statistics: rackStatistics,
          items: includeItemDetails ? sortedItems.map(item => ({
            itemId: item.itemId,
            name: item.name,
            description: item.description,
            quantity: item.quantity,
            category: item.category,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            createdBy: item.createdBy ? item.createdBy.username : 'Unknown'
          })) : [],
          auditHistory: includeHistory ? auditHistory.map(log => log.formatForDisplay()) : []
        }
      };
    } catch (error) {
      // Log the error
      await auditService.logAction({
        action: 'export',
        entityType: 'file',
        entityId: null,
        userId,
        request,
        success: false,
        duration: Date.now() - startTime,
        errorMessage: error.message,
        metadata: { reportType: 'rack', rackId }
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Apply report filters to get filtered data
   * @param {Object} filters - Filter criteria
   * @returns {Object} Filtered data
   */
  async applyReportFilters(filters) {
    try {
      const {
        category,
        rackId,
        zone,
        minQuantity,
        maxQuantity,
        lowStockThreshold,
        includeInactive,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder
      } = filters;

      // Build item query
      const itemQuery = {};

      // Category filter
      if (category) {
        itemQuery.category = { $regex: category, $options: 'i' };
      }

      // Rack filter
      if (rackId) {
        let targetRack = await Rack.findOne({ rackNumber: rackId.toUpperCase() });
        if (!targetRack && mongoose.Types.ObjectId.isValid(rackId)) {
          targetRack = await Rack.findById(rackId);
        }
        if (targetRack) {
          itemQuery.rackId = targetRack._id;
        } else {
          // If rack not found, return empty results
          return {
            success: true,
            items: [],
            racks: [],
            summary: { message: 'No items found - specified rack does not exist' }
          };
        }
      }

      // Quantity range filter
      if (minQuantity !== undefined || maxQuantity !== undefined) {
        itemQuery.quantity = {};
        if (minQuantity !== undefined) itemQuery.quantity.$gte = minQuantity;
        if (maxQuantity !== undefined) itemQuery.quantity.$lte = maxQuantity;
      }

      // Low stock filter
      if (lowStockThreshold !== undefined) {
        itemQuery.quantity = { ...itemQuery.quantity, $lte: lowStockThreshold };
      }

      // Date range filter
      if (dateFrom || dateTo) {
        itemQuery.createdAt = {};
        if (dateFrom) itemQuery.createdAt.$gte = new Date(dateFrom);
        if (dateTo) itemQuery.createdAt.$lte = new Date(dateTo);
      }

      // Get filtered items
      let items = await Item.find(itemQuery).populate(['rackId', 'createdBy']);

      // Build rack query
      const rackQuery = {};

      // Zone filter for racks
      if (zone) {
        rackQuery.zone = { $regex: zone, $options: 'i' };
      }

      // Active status filter for racks
      if (!includeInactive) {
        rackQuery.isActive = true;
      }

      // Get racks (either all matching zone/active filters, or specific racks that have items)
      let racks;
      if (rackId) {
        // If filtering by specific rack, only get that rack
        racks = await Rack.find({ ...rackQuery, _id: { $in: items.map(item => item.rackId).filter(Boolean) } });
      } else {
        // Get all racks matching the criteria, plus add item counts
        racks = await Rack.find(rackQuery);
        
        // Add item counts to racks
        for (let rack of racks) {
          const itemCount = await Item.countDocuments({ rackId: rack._id });
          rack.itemCount = itemCount;
        }
      }

      // Sort items
      items = this._sortItems(items, sortBy, sortOrder);

      // Generate summary
      const summary = {
        totalItems: items.length,
        totalRacks: racks.length,
        totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
        categoriesFound: [...new Set(items.map(item => item.category))].length,
        zonesFound: [...new Set(racks.map(rack => rack.zone))].length,
        filtersApplied: Object.keys(filters).filter(key => filters[key] !== undefined && filters[key] !== '').length
      };

      // Handle empty results
      if (items.length === 0) {
        summary.message = 'No items found matching the specified criteria';
      }

      return {
        success: true,
        items,
        racks,
        summary
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Format report data for print-ready output
   * @param {Object} reportData - Report data to format
   * @param {Object} options - Formatting options
   * @returns {Object} Print-formatted report
   */
  formatReportForPrint(reportData, options = {}) {
    try {
      const {
        includeHeader = true,
        includeFooter = true,
        pageSize = 'A4',
        orientation = 'portrait',
        fontSize = 10,
        includeTimestamp = true,
        companyName = 'Inventory Management System'
      } = options;

      const { report } = reportData;
      
      if (!report) {
        throw new Error('Invalid report data provided');
      }

      // Format header
      const header = includeHeader ? {
        title: report.metadata.reportType === 'inventory_report' ? 'Inventory Report' : 'Rack Report',
        companyName,
        generatedAt: includeTimestamp ? report.metadata.generatedAt : null,
        pageInfo: {
          size: pageSize,
          orientation,
          fontSize
        }
      } : null;

      // Format summary section
      const summarySection = {
        title: 'Summary',
        data: report.summary || {},
        statistics: report.statistics || {}
      };

      // Format main content based on report type
      let mainContent;
      if (report.metadata.reportType === 'inventory_report') {
        mainContent = {
          sections: [
            {
              title: 'Items',
              headers: ['Item ID', 'Name', 'Category', 'Quantity', 'Rack', 'Location'],
              rows: report.items.map(item => [
                item.itemId,
                item.name,
                item.category,
                item.quantity.toString(),
                item.rack ? item.rack.rackNumber : 'Unassigned',
                item.rack ? `${item.rack.location} (${item.rack.zone})` : 'N/A'
              ])
            },
            {
              title: 'Racks Summary',
              headers: ['Rack Number', 'Location', 'Zone', 'Utilization', 'Items'],
              rows: report.racks.map(rack => [
                rack.rackNumber,
                rack.location,
                rack.zone,
                `${rack.utilizationPercentage}%`,
                rack.itemCount ? rack.itemCount.toString() : '0'
              ])
            }
          ]
        };
      } else {
        // Rack report
        mainContent = {
          rackInfo: {
            title: `Rack ${report.rack.rackNumber} Details`,
            data: {
              'Rack Number': report.rack.rackNumber,
              'Location': report.rack.location,
              'Zone': report.rack.zone,
              'Capacity': report.rack.capacity,
              'Current Load': report.rack.currentLoad,
              'Available Capacity': report.rack.availableCapacity,
              'Utilization': `${report.rack.utilizationPercentage}%`,
              'Status': report.rack.isActive ? 'Active' : 'Inactive'
            }
          },
          sections: [
            {
              title: 'Items in Rack',
              headers: ['Item ID', 'Name', 'Description', 'Quantity', 'Category'],
              rows: report.items.map(item => [
                item.itemId,
                item.name,
                item.description || '',
                item.quantity.toString(),
                item.category
              ])
            }
          ]
        };
      }

      // Format footer
      const footer = includeFooter ? {
        generatedBy: 'Inventory Management System',
        timestamp: new Date().toISOString(),
        pageNumbers: true
      } : null;

      return {
        success: true,
        printReport: {
          header,
          summary: summarySection,
          content: mainContent,
          footer,
          formatting: {
            pageSize,
            orientation,
            fontSize,
            margins: {
              top: 50,
              bottom: 50,
              left: 50,
              right: 50
            }
          }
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
   * Export report to PDF format
   * @param {Object} reportData - Report data to export
   * @param {Object} options - PDF export options
   * @returns {Object} PDF export result with file path
   */
  async exportReportToPDF(reportData, options = {}) {
    try {
      const {
        filename,
        includeCharts = false,
        pageSize = 'A4',
        orientation = 'portrait'
      } = options;

      // Format report for print
      const printFormatResult = this.formatReportForPrint(reportData, {
        pageSize,
        orientation,
        includeHeader: true,
        includeFooter: true
      });

      if (!printFormatResult.success) {
        return printFormatResult;
      }

      const { printReport } = printFormatResult;

      // Generate filename if not provided
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const reportType = reportData.report.metadata.reportType;
      const defaultFilename = `${reportType}_${timestamp}.pdf`;
      const pdfFilename = filename || defaultFilename;

      // Ensure reports directory exists
      const reportsDir = path.join(process.cwd(), 'reports');
      if (!fs.existsSync(reportsDir)) {
        fs.mkdirSync(reportsDir, { recursive: true });
      }

      const filePath = path.join(reportsDir, pdfFilename);

      // Create PDF document
      const doc = new PDFDocument({
        size: pageSize.toUpperCase(),
        layout: orientation,
        margins: printReport.formatting.margins
      });

      // Pipe to file
      doc.pipe(fs.createWriteStream(filePath));

      // Add header
      if (printReport.header) {
        doc.fontSize(16).font('Helvetica-Bold');
        doc.text(printReport.header.title, { align: 'center' });
        doc.moveDown();
        
        if (printReport.header.companyName) {
          doc.fontSize(12).font('Helvetica');
          doc.text(printReport.header.companyName, { align: 'center' });
        }
        
        if (printReport.header.generatedAt) {
          doc.text(`Generated: ${new Date(printReport.header.generatedAt).toLocaleString()}`, { align: 'center' });
        }
        
        doc.moveDown(2);
      }

      // Add summary section
      if (printReport.summary) {
        doc.fontSize(14).font('Helvetica-Bold');
        doc.text(printReport.summary.title);
        doc.moveDown();
        
        doc.fontSize(10).font('Helvetica');
        
        // Add summary data
        Object.entries(printReport.summary.data).forEach(([key, value]) => {
          if (typeof value === 'object') return; // Skip complex objects
          doc.text(`${key}: ${value}`);
        });
        
        doc.moveDown(2);
      }

      // Add main content
      if (printReport.content) {
        // Handle rack info for rack reports
        if (printReport.content.rackInfo) {
          doc.fontSize(14).font('Helvetica-Bold');
          doc.text(printReport.content.rackInfo.title);
          doc.moveDown();
          
          doc.fontSize(10).font('Helvetica');
          Object.entries(printReport.content.rackInfo.data).forEach(([key, value]) => {
            doc.text(`${key}: ${value}`);
          });
          
          doc.moveDown(2);
        }

        // Add sections (tables)
        printReport.content.sections.forEach(section => {
          doc.fontSize(12).font('Helvetica-Bold');
          doc.text(section.title);
          doc.moveDown();
          
          if (section.rows.length === 0) {
            doc.fontSize(10).font('Helvetica');
            doc.text('No data available');
            doc.moveDown(2);
            return;
          }

          // Add table headers
          doc.fontSize(9).font('Helvetica-Bold');
          const headerY = doc.y;
          let currentX = doc.x;
          const columnWidth = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / section.headers.length;
          
          section.headers.forEach((header, index) => {
            doc.text(header, currentX, headerY, { width: columnWidth, align: 'left' });
            currentX += columnWidth;
          });
          
          doc.moveDown();
          
          // Add table rows
          doc.fontSize(8).font('Helvetica');
          section.rows.forEach(row => {
            const rowY = doc.y;
            currentX = doc.x;
            
            row.forEach((cell, index) => {
              const cellText = cell ? cell.toString() : '';
              doc.text(cellText, currentX, rowY, { width: columnWidth, align: 'left' });
              currentX += columnWidth;
            });
            
            doc.moveDown(0.5);
            
            // Add new page if needed
            if (doc.y > doc.page.height - doc.page.margins.bottom - 50) {
              doc.addPage();
            }
          });
          
          doc.moveDown(2);
        });
      }

      // Add footer
      if (printReport.footer) {
        const footerY = doc.page.height - doc.page.margins.bottom;
        doc.fontSize(8).font('Helvetica');
        doc.text(printReport.footer.generatedBy, doc.page.margins.left, footerY - 20);
        doc.text(new Date(printReport.footer.timestamp).toLocaleString(), 
                doc.page.width - doc.page.margins.right - 100, footerY - 20);
      }

      // Finalize PDF
      doc.end();

      return {
        success: true,
        pdf: {
          filename: pdfFilename,
          filePath,
          size: pageSize,
          orientation,
          generatedAt: new Date()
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
   * Calculate inventory statistics
   * @private
   */
  _calculateInventoryStatistics(items, racks) {
    const stats = {
      totalItems: items.length,
      totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
      totalRacks: racks.length,
      activeRacks: racks.filter(rack => rack.isActive).length,
      categories: {},
      zones: {},
      utilizationStats: {
        averageUtilization: 0,
        highUtilization: 0, // >80%
        mediumUtilization: 0, // 50-80%
        lowUtilization: 0 // <50%
      },
      itemsPerRack: {
        average: 0,
        max: 0,
        min: 0
      }
    };

    // Category breakdown
    items.forEach(item => {
      stats.categories[item.category] = (stats.categories[item.category] || 0) + 1;
    });

    // Zone breakdown and utilization stats
    racks.forEach(rack => {
      stats.zones[rack.zone] = (stats.zones[rack.zone] || 0) + 1;
      
      const utilization = rack.utilizationPercentage;
      if (utilization > 80) stats.utilizationStats.highUtilization++;
      else if (utilization >= 50) stats.utilizationStats.mediumUtilization++;
      else stats.utilizationStats.lowUtilization++;
    });

    // Calculate average utilization
    if (racks.length > 0) {
      stats.utilizationStats.averageUtilization = 
        racks.reduce((sum, rack) => sum + rack.utilizationPercentage, 0) / racks.length;
    }

    // Items per rack stats
    const itemCounts = racks.map(rack => rack.itemCount || 0);
    if (itemCounts.length > 0) {
      stats.itemsPerRack.average = itemCounts.reduce((sum, count) => sum + count, 0) / itemCounts.length;
      stats.itemsPerRack.max = Math.max(...itemCounts);
      stats.itemsPerRack.min = Math.min(...itemCounts);
    }

    return stats;
  }

  /**
   * Sort items based on criteria
   * @private
   */
  _sortItems(items, sortBy, sortOrder) {
    const order = sortOrder === 'desc' ? -1 : 1;
    
    return items.sort((a, b) => {
      let aVal, bVal;
      
      switch (sortBy) {
        case 'quantity':
          aVal = a.quantity;
          bVal = b.quantity;
          break;
        case 'category':
          aVal = a.category;
          bVal = b.category;
          break;
        case 'createdAt':
          aVal = a.createdAt;
          bVal = b.createdAt;
          break;
        case 'rack':
          aVal = a.rackId ? a.rackId.rackNumber : '';
          bVal = b.rackId ? b.rackId.rackNumber : '';
          break;
        default: // name
          aVal = a.name;
          bVal = b.name;
      }
      
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return aVal.localeCompare(bVal) * order;
      }
      
      if (aVal < bVal) return -1 * order;
      if (aVal > bVal) return 1 * order;
      return 0;
    });
  }

  /**
   * Get category breakdown for items
   * @private
   */
  _getCategoryBreakdown(items) {
    const breakdown = {};
    items.forEach(item => {
      if (!breakdown[item.category]) {
        breakdown[item.category] = {
          count: 0,
          totalQuantity: 0
        };
      }
      breakdown[item.category].count++;
      breakdown[item.category].totalQuantity += item.quantity;
    });
    return breakdown;
  }

}

module.exports = new ReportService();