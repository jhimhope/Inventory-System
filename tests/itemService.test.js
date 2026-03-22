const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const itemService = require('../src/services/itemService');
const Item = require('../src/models/Item');
const User = require('../src/models/User');
const Rack = require('../src/models/Rack');

describe('ItemService', () => {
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
      email: 'test@example.com',
      passwordHash: 'hashedpassword',
      role: 'operator'
    });
    await testUser.save();

    // Create test rack
    testRack = new Rack({
      rackNumber: 'R001',
      location: 'Warehouse A',
      capacity: 100,
      zone: 'A1'
    });
    await testRack.save();
  });

  describe('createItem', () => {
    test('should create item with valid data', async () => {
      const itemData = {
        name: 'Test Item',
        description: 'A test item',
        quantity: 10,
        category: 'Electronics'
      };

      const result = await itemService.createItem(itemData, testUser._id);

      expect(result.success).toBe(true);
      expect(result.item.name).toBe('Test Item');
      expect(result.item.quantity).toBe(10);
      expect(result.item.itemId).toBeDefined();
      expect(result.message).toBe('Item created successfully');
    });

    test('should fail when name is missing', async () => {
      const itemData = {
        quantity: 10
      };

      const result = await itemService.createItem(itemData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('name');
    });

    test('should fail when quantity is negative', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: -5
      };

      const result = await itemService.createItem(itemData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('negative');
    });

    test('should fail when quantity is not integer', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: 5.5
      };

      const result = await itemService.createItem(itemData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('whole number');
    });

    test('should create item with rack assignment', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: 10,
        rackId: testRack._id
      };

      const result = await itemService.createItem(itemData, testUser._id);

      expect(result.success).toBe(true);
      expect(result.item.rackId._id.toString()).toBe(testRack._id.toString());
    });

    test('should fail with invalid rack ID', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: 10,
        rackId: new mongoose.Types.ObjectId()
      };

      const result = await itemService.createItem(itemData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid rack ID');
    });
  });

  describe('getItem', () => {
    test('should retrieve item by itemId', async () => {
      const item = new Item({
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await item.save();

      const result = await itemService.getItem(item.itemId);

      expect(result.success).toBe(true);
      expect(result.item.name).toBe('Test Item');
      expect(result.item.itemId).toBe(item.itemId);
    });

    test('should retrieve item by MongoDB _id', async () => {
      const item = new Item({
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await item.save();

      const result = await itemService.getItem(item._id.toString());

      expect(result.success).toBe(true);
      expect(result.item.name).toBe('Test Item');
    });

    test('should fail when item not found', async () => {
      const result = await itemService.getItem('NONEXISTENT');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item not found');
    });
  });

  describe('updateItem', () => {
    let testItem;

    beforeEach(async () => {
      testItem = new Item({
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should update item successfully', async () => {
      const updates = {
        name: 'Updated Item',
        quantity: 15
      };

      const result = await itemService.updateItem(testItem.itemId, updates, testUser._id);

      expect(result.success).toBe(true);
      expect(result.item.name).toBe('Updated Item');
      expect(result.item.quantity).toBe(15);
    });

    test('should fail with invalid update fields', async () => {
      const updates = {
        invalidField: 'value'
      };

      const result = await itemService.updateItem(testItem.itemId, updates, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid update fields');
    });

    test('should fail when item not found', async () => {
      const updates = { name: 'Updated' };
      const result = await itemService.updateItem('NONEXISTENT', updates, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item not found');
    });
  });

  describe('deleteItem', () => {
    let testItem;

    beforeEach(async () => {
      testItem = new Item({
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should delete item successfully', async () => {
      const result = await itemService.deleteItem(testItem.itemId, testUser._id);

      expect(result.success).toBe(true);
      expect(result.message).toBe('Item deleted successfully');
      expect(result.deletedItem.itemId).toBe(testItem.itemId);

      // Verify item is actually deleted
      const deletedItem = await Item.findById(testItem._id);
      expect(deletedItem).toBeNull();
    });

    test('should fail when item not found', async () => {
      const result = await itemService.deleteItem('NONEXISTENT', testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item not found');
    });
  });

  describe('searchItems', () => {
    beforeEach(async () => {
      // Create test items
      const items = [
        {
          name: 'Laptop Computer',
          description: 'High-performance laptop',
          quantity: 5,
          category: 'Electronics',
          createdBy: testUser._id
        },
        {
          name: 'Office Chair',
          description: 'Ergonomic office chair',
          quantity: 20,
          category: 'Furniture',
          createdBy: testUser._id
        },
        {
          name: 'Wireless Mouse',
          description: 'Bluetooth wireless mouse',
          quantity: 2,
          category: 'Electronics',
          createdBy: testUser._id
        }
      ];

      for (const itemData of items) {
        const item = new Item(itemData);
        await item.save();
      }
    });

    test('should search items by text', async () => {
      const result = await itemService.searchItems({ searchTerm: 'laptop' });

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].name).toBe('Laptop Computer');
    });

    test('should filter items by category', async () => {
      const result = await itemService.searchItems({ category: 'Electronics' });

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(2);
      expect(result.items.every(item => item.category === 'Electronics')).toBe(true);
    });

    test('should filter items by quantity range', async () => {
      const result = await itemService.searchItems({ 
        minQuantity: 5, 
        maxQuantity: 20 
      });

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(2);
      expect(result.items.every(item => item.quantity >= 5 && item.quantity <= 20)).toBe(true);
    });

    test('should return paginated results', async () => {
      const result = await itemService.searchItems({ 
        page: 1, 
        limit: 2 
      });

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(2);
      expect(result.pagination.currentPage).toBe(1);
      expect(result.pagination.totalItems).toBe(3);
      expect(result.pagination.totalPages).toBe(2);
    });
  });

  describe('assignToRack', () => {
    let testItem;

    beforeEach(async () => {
      testItem = new Item({
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should assign item to rack successfully', async () => {
      const result = await itemService.assignToRack(testItem.itemId, testRack._id, testUser._id);

      expect(result.success).toBe(true);
      expect(result.item.rackId._id.toString()).toBe(testRack._id.toString());
      expect(result.message).toBe('Item assigned to rack successfully');
    });

    test('should fail with invalid rack ID', async () => {
      const invalidRackId = new mongoose.Types.ObjectId();
      const result = await itemService.assignToRack(testItem.itemId, invalidRackId, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack not found');
    });

    test('should fail when item not found', async () => {
      const result = await itemService.assignToRack('NONEXISTENT', testRack._id, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item not found');
    });
  });

  describe('getLowStockItems', () => {
    beforeEach(async () => {
      const items = [
        { name: 'Low Stock Item 1', quantity: 5, createdBy: testUser._id },
        { name: 'Low Stock Item 2', quantity: 8, createdBy: testUser._id },
        { name: 'High Stock Item', quantity: 50, createdBy: testUser._id }
      ];

      for (const itemData of items) {
        const item = new Item(itemData);
        await item.save();
      }
    });

    test('should return low stock items with default threshold', async () => {
      const result = await itemService.getLowStockItems();

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(2);
      expect(result.threshold).toBe(10);
      expect(result.items.every(item => item.quantity <= 10)).toBe(true);
    });

    test('should return low stock items with custom threshold', async () => {
      const result = await itemService.getLowStockItems(6);

      expect(result.success).toBe(true);
      expect(result.items).toHaveLength(1);
      expect(result.threshold).toBe(6);
      expect(result.items[0].quantity).toBe(5);
    });
  });
});