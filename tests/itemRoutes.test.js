const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const app = require('../src/server');
const User = require('../src/models/User');
const Item = require('../src/models/Item');
const Rack = require('../src/models/Rack');
const authService = require('../src/services/authService');

describe('Item Routes', () => {
  let mongoServer;
  let testUser;
  let authToken;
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

    // Generate auth token
    const tokens = authService.generateTokens(testUser);
    authToken = tokens.accessToken;

    // Create test rack
    testRack = new Rack({
      rackNumber: 'R001',
      location: 'Warehouse A',
      capacity: 100,
      zone: 'A1'
    });
    await testRack.save();
  });

  describe('POST /api/items', () => {
    test('should create item with valid data', async () => {
      const itemData = {
        name: 'Test Item',
        description: 'A test item',
        quantity: 10,
        category: 'Electronics'
      };

      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send(itemData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.name).toBe('Test Item');
      expect(response.body.data.item.quantity).toBe(10);
      expect(response.body.data.item.itemId).toBeDefined();
    });

    test('should fail without authentication', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: 10
      };

      const response = await request(app)
        .post('/api/items')
        .send(itemData)
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NO_TOKEN');
    });

    test('should fail with missing required fields', async () => {
      const itemData = {
        description: 'Missing name and quantity'
      };

      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send(itemData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/items', () => {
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
        }
      ];

      for (const itemData of items) {
        const item = new Item(itemData);
        await item.save();
      }
    });

    test('should retrieve all items', async () => {
      const response = await request(app)
        .get('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(2);
      expect(response.body.data.pagination).toBeDefined();
    });

    test('should filter items by category', async () => {
      const response = await request(app)
        .get('/api/items?category=Electronics')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.items[0].category).toBe('Electronics');
    });

    test('should search items by text', async () => {
      const response = await request(app)
        .get('/api/items?searchTerm=laptop')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.items[0].name).toBe('Laptop Computer');
    });
  });

  describe('GET /api/items/:id', () => {
    let testItem;

    beforeEach(async () => {
      testItem = new Item({
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should retrieve item by ID', async () => {
      const response = await request(app)
        .get(`/api/items/${testItem.itemId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.name).toBe('Test Item');
      expect(response.body.data.item.itemId).toBe(testItem.itemId);
    });

    test('should return 404 for non-existent item', async () => {
      const response = await request(app)
        .get('/api/items/NONEXISTENT')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('ITEM_NOT_FOUND');
    });
  });

  describe('PUT /api/items/:id', () => {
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

      const response = await request(app)
        .put(`/api/items/${testItem.itemId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(updates)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.name).toBe('Updated Item');
      expect(response.body.data.item.quantity).toBe(15);
    });

    test('should fail with no updates provided', async () => {
      const response = await request(app)
        .put(`/api/items/${testItem.itemId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NO_UPDATES_PROVIDED');
    });
  });

  describe('DELETE /api/items/:id', () => {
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
      const response = await request(app)
        .delete(`/api/items/${testItem.itemId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.deletedItem.itemId).toBe(testItem.itemId);

      // Verify item is actually deleted
      const deletedItem = await Item.findById(testItem._id);
      expect(deletedItem).toBeNull();
    });

    test('should return 404 for non-existent item', async () => {
      const response = await request(app)
        .delete('/api/items/NONEXISTENT')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('ITEM_DELETE_ERROR');
    });
  });

  describe('POST /api/items/:id/assign-rack', () => {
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
      const response = await request(app)
        .post(`/api/items/${testItem.itemId}/assign-rack`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ rackId: testRack._id })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.rackId._id).toBe(testRack._id.toString());
    });

    test('should fail with missing rackId', async () => {
      const response = await request(app)
        .post(`/api/items/${testItem.itemId}/assign-rack`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/items/low-stock/:threshold?', () => {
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
      const response = await request(app)
        .get('/api/items/low-stock')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(2);
      expect(response.body.data.threshold).toBe(10);
    });

    test('should return low stock items with custom threshold', async () => {
      const response = await request(app)
        .get('/api/items/low-stock/6')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.threshold).toBe(6);
    });
  });
});