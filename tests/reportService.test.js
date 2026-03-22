const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const reportService = require('../src/services/reportService');
const Item = require('../src/models/Item');
const Rack = require('../src/models/Rack');
const User = require('../src/models/User');

describe('ReportService', () => {
  let mongoServer;
  let testUser, testRack1, testRack2, testItem1, testItem2, testItem3;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    await mongoose.connect(mongoUri);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    // Clear all collections before each test
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }

    // Create test user
    testUser = new User({
      username: 'testuser',
      email: 'test@example.com',
      passwordHash: 'hashedpassword',
      role: 'operator'
    });
    await testUser.save();

    // Create test racks
    testRack1 = new Rack({
      rackNumber: 'A001',
      location: 'Warehouse A',
      zone: 'Zone 1',
      capacity: 100,
      currentLoad: 0,
      isActive: true
    });
    await testRack1.save();

    testRack2 = new Rack({
      rackNumber: 'B001',
      location: 'Warehouse B',
      zone: 'Zone 2',
      capacity: 50,
      currentLoad: 0,
      isActive: true
    });
    await testRack2.save();

    // Create test items
    testItem1 = new Item({
      name: 'Test Item 1',
      description: 'First test item',
      quantity: 10,
      category: 'Electronics',
      rackId: testRack1._id,
      createdBy: testUser._id
    });
    await testItem1.save();

    testItem2 = new Item({
      name: 'Test Item 2',
      description: 'Second test item',
      quantity: 5,
      category: 'Tools',
      rackId: testRack1._id,
      createdBy: testUser._id
    });
    await testItem2.save();

    testItem3 = new Item({
      name: 'Test Item 3',
      description: 'Third test item',
      quantity: 20,
      category: 'Electronics',
      rackId: testRack2._id,
      createdBy: testUser._id
    });
    await testItem3.save();

    // Update rack loads
    await testRack1.addItems(15); // 10 + 5
    await testRack2.addItems(20);
  });

  describe('generateInventoryReport', () => {
    test('should generate basic inventory report without filters', async () => {
      const result = await reportService.generateInventoryReport({}, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report).toBeDefined();
      expect(result.report.metadata).toBeDefined();
      expect(result.report.metadata.reportType).toBe('inventory_report');
      expect(result.report.metadata.generatedBy).toBe(testUser._id);
      expect(result.report.items).toHaveLength(3);
      expect(result.report.racks).toHaveLength(2);
      expect(result.report.summary.totalItems).toBe(3);
      expect(result.report.summary.totalQuantity).toBe(35);
    });

    test('should filter inventory report by category', async () => {
      const filters = { category: 'Electronics' };
      const result = await reportService.generateInventoryReport(filters, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items).toHaveLength(2);
      expect(result.report.items.every(item => item.category === 'Electronics')).toBe(true);
      expect(result.report.summary.totalQuantity).toBe(30); // 10 + 20
    });

    test('should filter inventory report by rack', async () => {
      const filters = { rackId: testRack1._id.toString() };
      const result = await reportService.generateInventoryReport(filters, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items).toHaveLength(2);
      expect(result.report.items.every(item => item.rack.rackNumber === 'A001')).toBe(true);
      expect(result.report.summary.totalQuantity).toBe(15); // 10 + 5
    });

    test('should filter inventory report by quantity range', async () => {
      const filters = { minQuantity: 10, maxQuantity: 15 };
      const result = await reportService.generateInventoryReport(filters, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items).toHaveLength(1);
      expect(result.report.items[0].quantity).toBe(10);
    });

    test('should handle low stock threshold filter', async () => {
      const filters = { lowStockThreshold: 8 };
      const result = await reportService.generateInventoryReport(filters, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items).toHaveLength(1);
      expect(result.report.items[0].quantity).toBe(5);
    });

    test('should sort items correctly', async () => {
      const filters = { sortBy: 'quantity', sortOrder: 'desc' };
      const result = await reportService.generateInventoryReport(filters, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items[0].quantity).toBe(20);
      expect(result.report.items[1].quantity).toBe(10);
      expect(result.report.items[2].quantity).toBe(5);
    });

    test('should handle empty results appropriately', async () => {
      const filters = { category: 'NonExistent' };
      const result = await reportService.generateInventoryReport(filters, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items).toHaveLength(0);
      expect(result.report.summary.message).toContain('No items found');
    });
  });

  describe('generateRackReport', () => {
    test('should generate rack report by rack number', async () => {
      const result = await reportService.generateRackReport('A001', {}, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report).toBeDefined();
      expect(result.report.metadata.reportType).toBe('rack_report');
      expect(result.report.rack.rackNumber).toBe('A001');
      expect(result.report.items).toHaveLength(2);
      expect(result.report.statistics.totalItems).toBe(2);
      expect(result.report.statistics.totalQuantity).toBe(15);
    });

    test('should generate rack report by ObjectId', async () => {
      const result = await reportService.generateRackReport(testRack2._id.toString(), {}, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.rack.rackNumber).toBe('B001');
      expect(result.report.items).toHaveLength(1);
      expect(result.report.statistics.totalQuantity).toBe(20);
    });

    test('should handle rack not found', async () => {
      const result = await reportService.generateRackReport('NONEXISTENT', {}, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack not found');
    });

    test('should exclude item details when requested', async () => {
      const options = { includeItemDetails: false };
      const result = await reportService.generateRackReport('A001', options, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items).toHaveLength(0);
      expect(result.report.statistics.totalItems).toBe(2); // Statistics still calculated
    });

    test('should sort rack items correctly', async () => {
      const options = { sortBy: 'quantity', sortOrder: 'asc' };
      const result = await reportService.generateRackReport('A001', options, testUser._id);

      expect(result.success).toBe(true);
      expect(result.report.items[0].quantity).toBe(5);
      expect(result.report.items[1].quantity).toBe(10);
    });
  });

  describe('applyReportFilters', () => {
    test('should apply multiple filters correctly', async () => {
      const filters = {
        category: 'Electronics',
        minQuantity: 15,
        zone: 'Zone 2'
      };
      const result = await reportService.applyReportFilters(filters);

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].name).toBe('Test Item 3');
      expect(result.racks).toHaveLength(1);
      expect(result.racks[0].rackNumber).toBe('B001');
    });

    test('should handle non-existent rack filter', async () => {
      const filters = { rackId: 'NONEXISTENT' };
      const result = await reportService.applyReportFilters(filters);

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(0);
      expect(result.summary.message).toContain('No items found');
    });
  });

  describe('formatReportForPrint', () => {
    test('should format inventory report for printing', async () => {
      const reportResult = await reportService.generateInventoryReport({}, testUser._id);
      const printResult = reportService.formatReportForPrint(reportResult);

      expect(printResult.success).toBe(true);
      expect(printResult.printReport).toBeDefined();
      expect(printResult.printReport.header).toBeDefined();
      expect(printResult.printReport.header.title).toBe('Inventory Report');
      expect(printResult.printReport.content.sections).toHaveLength(2);
      expect(printResult.printReport.content.sections[0].title).toBe('Items');
      expect(printResult.printReport.content.sections[1].title).toBe('Racks Summary');
    });

    test('should format rack report for printing', async () => {
      const reportResult = await reportService.generateRackReport('A001', {}, testUser._id);
      const printResult = reportService.formatReportForPrint(reportResult);

      expect(printResult.success).toBe(true);
      expect(printResult.printReport.content.rackInfo).toBeDefined();
      expect(printResult.printReport.content.rackInfo.title).toContain('Rack A001');
      expect(printResult.printReport.content.sections).toHaveLength(1);
      expect(printResult.printReport.content.sections[0].title).toBe('Items in Rack');
    });

    test('should handle custom print options', async () => {
      const reportResult = await reportService.generateInventoryReport({}, testUser._id);
      const options = {
        pageSize: 'Letter',
        orientation: 'landscape',
        fontSize: 12,
        companyName: 'Test Company'
      };
      const printResult = reportService.formatReportForPrint(reportResult, options);

      expect(printResult.success).toBe(true);
      expect(printResult.printReport.formatting.pageSize).toBe('Letter');
      expect(printResult.printReport.formatting.orientation).toBe('landscape');
      expect(printResult.printReport.header.companyName).toBe('Test Company');
    });

    test('should handle invalid report data', async () => {
      const printResult = reportService.formatReportForPrint({});

      expect(printResult.success).toBe(false);
      expect(printResult.error).toContain('Invalid report data');
    });
  });

  describe('exportReportToPDF', () => {
    test('should export inventory report to PDF', async () => {
      const reportResult = await reportService.generateInventoryReport({}, testUser._id);
      const pdfResult = await reportService.exportReportToPDF(reportResult);

      expect(pdfResult.success).toBe(true);
      expect(pdfResult.pdf).toBeDefined();
      expect(pdfResult.pdf.filename).toMatch(/inventory_report_.*\.pdf/);
      expect(pdfResult.pdf.filePath).toBeDefined();
      expect(pdfResult.pdf.size).toBe('A4');
      expect(pdfResult.pdf.orientation).toBe('portrait');
    });

    test('should export rack report to PDF with custom options', async () => {
      const reportResult = await reportService.generateRackReport('A001', {}, testUser._id);
      const options = {
        filename: 'custom_rack_report.pdf',
        pageSize: 'Letter',
        orientation: 'landscape'
      };
      const pdfResult = await reportService.exportReportToPDF(reportResult, options);

      expect(pdfResult.success).toBe(true);
      expect(pdfResult.pdf.filename).toBe('custom_rack_report.pdf');
      expect(pdfResult.pdf.size).toBe('Letter');
      expect(pdfResult.pdf.orientation).toBe('landscape');
    });

    test('should handle invalid report data for PDF export', async () => {
      const pdfResult = await reportService.exportReportToPDF({});

      expect(pdfResult.success).toBe(false);
      expect(pdfResult.error).toBeDefined();
    });
  });
});