const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/server');
const User = require('../src/models/User');
const Rack = require('../src/models/Rack');
const Item = require('../src/models/Item');
const authService = require('../src/services/authService');

describe('Assignment Routes', () => {
  let mongoServer;
  let testUser;
  let authToken;
  let testRack;
  let testItem;

  beforeAll(async () => {
    // Set JWT secret for testing
    process.env.JWT_SECRET = 'test-secret-key';
    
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
    await User.deleteMany({});
    await Rack.deleteMany({});
    await Item.deleteMany({});

    // Create test user
    testUser = new User({
      username: 'testuser',
      passwordHash: 'hashedpassword',
      email: 'test@example.com',
      role: 'operator'
    });
    await testUser.save();

    // Generate auth token using the auth service
    const tokens = authService.generateTokens(testUser);
    authToken = tokens.accessToken;

    // Create test rack
    testRack = new Rack({
      rackNumber: 'A-001',
      location: 'Warehouse A',
      capacity: 100
    });
    await testRack.save();

    // Create test item
    testItem = new Item({
      itemId: 'ITEM-001',
      name: 'Test Item',
      quantity: 10,
      createdBy: testUser._id
    });
    await testItem.save();
  });

  describe('POST /api/assignments/assign', () => {
    test('should assign item to rack successfully', async () => {
      const assignmentData = {
        itemId: testItem.itemId,
        rackId: testRack.rackNumber
      };

      const response = await request(app)
        .post('/api/assignments/assign')
        .set('Authorization', `Bearer ${authToken}`)
        .send(assignmentData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.rackId.rackNumber).toBe('A-001');
      expect(response.body.message).toContain('assigned to rack A-001 successfully');
    });

    test('should reject assignment without authentication', async () => {
      const assignmentData = {
        itemId: testItem.itemId,
        rackId: testRack.rackNumber
      };

      await request(app)
        .post('/api/assignments/assign')
        .send(assignmentData)
        .expect(401);
    });

    test('should reject assignment without required fields', async () => {
      const assignmentData = {
        itemId: testItem.itemId
        // Missing rackId
      };

      const response = await request(app)
        .post('/api/assignments/assign')
        .set('Authorization', `Bearer ${authToken}`)
        .send(assignmentData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('Missing required fields');
    });

    test('should reject assignment to non-existent rack', async () => {
      const assignmentData = {
        itemId: testItem.itemId,
        rackId: 'NON-EXISTENT'
      };

      const response = await request(app)
        .post('/api/assignments/assign')
        .set('Authorization', `Bearer ${authToken}`)
        .send(assignmentData)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toBe('Rack not found');
    });
  });

  describe('POST /api/assignments/move', () => {
    let sourceRack;
    let targetRack;

    beforeEach(async () => {
      // Create source rack and assign item to it
      sourceRack = new Rack({
        rackNumber: 'SOURCE-001',
        capacity: 100
      });
      await sourceRack.save();

      // Create target rack
      targetRack = new Rack({
        rackNumber: 'TARGET-001',
        capacity: 100
      });
      await targetRack.save();

      // Assign item to source rack first
      testItem.rackId = sourceRack._id;
      await testItem.save();
      sourceRack.currentLoad = testItem.quantity;
      await sourceRack.save();
    });

    test('should move item between racks successfully', async () => {
      const moveData = {
        itemId: testItem.itemId,
        newRackId: targetRack.rackNumber
      };

      const response = await request(app)
        .post('/api/assignments/move')
        .set('Authorization', `Bearer ${authToken}`)
        .send(moveData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.rackId.rackNumber).toBe('TARGET-001');
      expect(response.body.message).toContain('moved from rack SOURCE-001 to TARGET-001');
    });

    test('should reject move without required fields', async () => {
      const moveData = {
        itemId: testItem.itemId
        // Missing newRackId
      };

      const response = await request(app)
        .post('/api/assignments/move')
        .set('Authorization', `Bearer ${authToken}`)
        .send(moveData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('Missing required fields');
    });
  });

  describe('POST /api/assignments/remove', () => {
    beforeEach(async () => {
      // Assign item to rack first
      testItem.rackId = testRack._id;
      await testItem.save();
      testRack.currentLoad = testItem.quantity;
      await testRack.save();
    });

    test('should remove item from rack successfully', async () => {
      const removeData = {
        itemId: testItem.itemId
      };

      const response = await request(app)
        .post('/api/assignments/remove')
        .set('Authorization', `Bearer ${authToken}`)
        .send(removeData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.rackId).toBeNull();
      expect(response.body.message).toContain('removed from rack A-001 successfully');
    });

    test('should reject removal of unassigned item', async () => {
      // Remove item from rack first
      testItem.rackId = null;
      await testItem.save();

      const removeData = {
        itemId: testItem.itemId
      };

      const response = await request(app)
        .post('/api/assignments/remove')
        .set('Authorization', `Bearer ${authToken}`)
        .send(removeData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toBe('Item is not assigned to any rack');
    });
  });

  describe('Alternative URL parameter endpoints', () => {
    test('POST /api/assignments/:itemId/assign/:rackId should work', async () => {
      const response = await request(app)
        .post(`/api/assignments/${testItem.itemId}/assign/${testRack.rackNumber}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.item.rackId.rackNumber).toBe('A-001');
    });

    test('DELETE /api/assignments/:itemId should work', async () => {
      // Assign item to rack first
      testItem.rackId = testRack._id;
      await testItem.save();
      
      // Update rack load to match the item quantity
      testRack.currentLoad = testItem.quantity;
      await testRack.save();

      const response = await request(app)
        .delete(`/api/assignments/${testItem.itemId}`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.item.rackId).toBeNull();
    });
  });
});