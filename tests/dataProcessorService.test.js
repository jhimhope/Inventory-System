const dataProcessorService = require('../src/services/dataProcessorService');
const Item = require('../src/models/Item');
const Rack = require('../src/models/Rack');
const User = require('../src/models/User');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

describe('DataProcessorService', () => {
  let mongoServer;
  let testUser;
  let testRack;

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
    // Clear all collections
    await Item.deleteMany({});
    await User.deleteMany({});
    await Rack.deleteMany({});
    
    // Create test user
    testUser = new User({
      username: 'testuser',
      passwordHash: 'hashedpassword',
      email: 'test@example.com',
      role: 'operator'
    });
    await testUser.save();

    // Create test rack
    testRack = new Rack({
      rackNumber: 'RACK-001',
      location: 'Warehouse A',
      capacity: 100,
      zone: 'Zone A'
    });
    await testRack.save();
  });

  describe('CSV Import', () => {
    test('should import valid CSV data successfully', async () => {
      const csvData = `name,description,quantity,category
Test Item 1,Description 1,10,Electronics
Test Item 2,Description 2,20,Tools`;
      
      const buffer = Buffer.from(csvData);
      const result = await dataProcessorService.importFromCSV(buffer, testUser._id);
      
      expect(result.successful).toBe(2);
      expect(result.failed).toBe(0);
      expect(result.duplicates).toBe(0);
      expect(result.format).toBe('CSV');
      
      // Verify items were created
      const items = await Item.find({});
      expect(items).toHaveLength(2);
      expect(items[0].name).toBe('Test Item 1');
      expect(items[1].name).toBe('Test Item 2');
    });

    test('should handle CSV with rack assignments', async () => {
      const csvData = `name,description,quantity,category,rack_number
Test Item 1,Description 1,10,Electronics,RACK-001`;
      
      const buffer = Buffer.from(csvData);
      const result = await dataProcessorService.importFromCSV(buffer, testUser._id);
      
      expect(result.successful).toBe(1);
      expect(result.failed).toBe(0);
      
      const item = await Item.findOne({ name: 'Test Item 1' }).populate('rackId');
      expect(item.rackId.rackNumber).toBe('RACK-001');
    });

    test('should handle validation errors in CSV', async () => {
      const csvData = `name,description,quantity,category
,Description 1,10,Electronics
Test Item 2,Description 2,-5,Tools
Test Item 3,Description 3,abc,Electronics`;
      
      const buffer = Buffer.from(csvData);
      const result = await dataProcessorService.importFromCSV(buffer, testUser._id);
      
      expect(result.successful).toBe(0);
      expect(result.failed).toBe(3);
      expect(result.errors).toHaveLength(3);
      expect(result.errors[0].error).toContain('Name is required');
      expect(result.errors[1].error).toContain('non-negative number');
      expect(result.errors[2].error).toContain('non-negative number');
    });

    test('should prevent duplicate imports', async () => {
      // First import
      const csvData1 = `item_id,name,description,quantity,category
ITEM-001,Test Item 1,Description 1,10,Electronics`;
      
      const buffer1 = Buffer.from(csvData1);
      await dataProcessorService.importFromCSV(buffer1, testUser._id);
      
      // Second import with same item ID
      const csvData2 = `item_id,name,description,quantity,category
ITEM-001,Test Item 2,Description 2,20,Tools`;
      
      const buffer2 = Buffer.from(csvData2);
      const result = await dataProcessorService.importFromCSV(buffer2, testUser._id);
      
      expect(result.successful).toBe(0);
      expect(result.duplicates).toBe(1);
      expect(result.errors[0].error).toContain('Duplicate item ID');
    });
  });

  describe('JSON Import', () => {
    test('should import valid JSON data successfully', async () => {
      const jsonData = [
        {
          name: 'Test Item 1',
          description: 'Description 1',
          quantity: 10,
          category: 'Electronics'
        },
        {
          name: 'Test Item 2',
          description: 'Description 2',
          quantity: 20,
          category: 'Tools'
        }
      ];
      
      const buffer = Buffer.from(JSON.stringify(jsonData));
      const result = await dataProcessorService.importFromJSON(buffer, testUser._id);
      
      expect(result.successful).toBe(2);
      expect(result.failed).toBe(0);
      expect(result.format).toBe('JSON');
      
      const items = await Item.find({});
      expect(items).toHaveLength(2);
    });

    test('should handle single object JSON', async () => {
      const jsonData = {
        name: 'Test Item 1',
        description: 'Description 1',
        quantity: 10,
        category: 'Electronics'
      };
      
      const buffer = Buffer.from(JSON.stringify(jsonData));
      const result = await dataProcessorService.importFromJSON(buffer, testUser._id);
      
      expect(result.successful).toBe(1);
      expect(result.failed).toBe(0);
    });

    test('should handle invalid JSON', async () => {
      const invalidJson = '{ invalid json }';
      const buffer = Buffer.from(invalidJson);
      
      await expect(dataProcessorService.importFromJSON(buffer, testUser._id))
        .rejects.toThrow('JSON parsing error');
    });
  });

  describe('CSV Export', () => {
    beforeEach(async () => {
      // Create test items
      await Item.create([
        {
          itemId: 'ITEM-001',
          name: 'Test Item 1',
          description: 'Description 1',
          quantity: 10,
          category: 'Electronics',
          rackId: testRack._id,
          createdBy: testUser._id
        },
        {
          itemId: 'ITEM-002',
          name: 'Test Item 2',
          description: 'Description 2',
          quantity: 20,
          category: 'Tools',
          createdBy: testUser._id
        }
      ]);
    });

    test('should export all items to CSV', async () => {
      const result = await dataProcessorService.exportToCSV();
      
      expect(result.success).toBe(true);
      expect(result.format).toBe('CSV');
      expect(result.itemCount).toBe(2);
      expect(result.fileName).toMatch(/\.csv$/);
      
      // Check file exists
      const fs = require('fs');
      expect(fs.existsSync(result.filePath)).toBe(true);
      
      // Check file content
      const content = fs.readFileSync(result.filePath, 'utf8');
      expect(content).toContain('Item ID,Name,Description');
      expect(content).toContain('ITEM-001,Test Item 1');
      expect(content).toContain('ITEM-002,Test Item 2');
    });

    test('should export filtered items to CSV', async () => {
      const criteria = { category: 'Electronics' };
      const result = await dataProcessorService.exportToCSV(criteria);
      
      expect(result.success).toBe(true);
      expect(result.itemCount).toBe(1);
      
      const fs = require('fs');
      const content = fs.readFileSync(result.filePath, 'utf8');
      expect(content).toContain('ITEM-001,Test Item 1');
      expect(content).not.toContain('ITEM-002,Test Item 2');
    });

    test('should handle empty export results', async () => {
      const criteria = { category: 'NonExistent' };
      
      await expect(dataProcessorService.exportToCSV(criteria))
        .rejects.toThrow('No items found matching the export criteria');
    });
  });

  describe('JSON Export', () => {
    beforeEach(async () => {
      await Item.create([
        {
          itemId: 'ITEM-001',
          name: 'Test Item 1',
          description: 'Description 1',
          quantity: 10,
          category: 'Electronics',
          rackId: testRack._id,
          createdBy: testUser._id
        }
      ]);
    });

    test('should export items to JSON', async () => {
      const result = await dataProcessorService.exportToJSON();
      
      expect(result.success).toBe(true);
      expect(result.format).toBe('JSON');
      expect(result.itemCount).toBe(1);
      expect(result.fileName).toMatch(/\.json$/);
      
      // Check file content
      const fs = require('fs');
      const content = fs.readFileSync(result.filePath, 'utf8');
      const jsonData = JSON.parse(content);
      
      expect(jsonData.exportInfo.totalItems).toBe(1);
      expect(jsonData.items).toHaveLength(1);
      expect(jsonData.items[0].itemId).toBe('ITEM-001');
      expect(jsonData.items[0].rack.rackNumber).toBe('RACK-001');
    });
  });

  describe('Data Validation', () => {
    test('should validate import data correctly', async () => {
      const validData = {
        name: 'Test Item',
        description: 'Test Description',
        quantity: '10',
        category: 'Electronics'
      };
      
      const result = await dataProcessorService.validateImportData(validData, 1);
      
      expect(result.name).toBe('Test Item');
      expect(result.quantity).toBe(10);
      expect(result.category).toBe('Electronics');
    });

    test('should handle field mapping', async () => {
      const dataWithMappedFields = {
        item_name: 'Test Item',
        desc: 'Test Description',
        qty: '10'
      };
      
      const result = await dataProcessorService.validateImportData(dataWithMappedFields, 1);
      
      expect(result.name).toBe('Test Item');
      expect(result.description).toBe('Test Description');
      expect(result.quantity).toBe(10);
    });

    test('should reject invalid data', async () => {
      const invalidData = {
        name: '',
        quantity: 'invalid'
      };
      
      await expect(dataProcessorService.validateImportData(invalidData, 1))
        .rejects.toThrow('validation errors');
    });
  });

  describe('Export Statistics', () => {
    beforeEach(async () => {
      await Item.create([
        {
          itemId: 'ITEM-001',
          name: 'Test Item 1',
          quantity: 10,
          category: 'Electronics',
          createdBy: testUser._id
        },
        {
          itemId: 'ITEM-002',
          name: 'Test Item 2',
          quantity: 20,
          category: 'Electronics',
          createdBy: testUser._id
        },
        {
          itemId: 'ITEM-003',
          name: 'Test Item 3',
          quantity: 15,
          category: 'Tools',
          createdBy: testUser._id
        }
      ]);
    });

    test('should generate export statistics', async () => {
      const stats = await dataProcessorService.getExportStatistics();
      
      expect(stats.totalItems).toBe(3);
      expect(stats.totalQuantity).toBe(45);
      expect(stats.averageQuantity).toBe(15);
      expect(stats.categories.Electronics).toBe(2);
      expect(stats.categories.Tools).toBe(1);
    });

    test('should generate filtered statistics', async () => {
      const criteria = { category: 'Electronics' };
      const stats = await dataProcessorService.getExportStatistics(criteria);
      
      expect(stats.totalItems).toBe(2);
      expect(stats.totalQuantity).toBe(30);
      expect(stats.categories.Electronics).toBe(2);
      expect(stats.categories.Tools).toBeUndefined();
    });
  });

  describe('CSV Value Escaping', () => {
    test('should escape CSV values with commas', () => {
      const value = 'Item, with comma';
      const escaped = dataProcessorService.escapeCsvValue(value);
      expect(escaped).toBe('"Item, with comma"');
    });

    test('should escape CSV values with quotes', () => {
      const value = 'Item "with quotes"';
      const escaped = dataProcessorService.escapeCsvValue(value);
      expect(escaped).toBe('"Item ""with quotes"""');
    });

    test('should not escape simple values', () => {
      const value = 'Simple Item';
      const escaped = dataProcessorService.escapeCsvValue(value);
      expect(escaped).toBe('Simple Item');
    });
  });
});