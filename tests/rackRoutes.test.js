const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/server');
const User = require('../src/models/User');
const Rack = require('../src/models/Rack');
const Item = require('../src/models/Item');
const authService = require('../src/services/authService');

describe('Rack Routes', () => {
  let mongoServer;
  let testUser;
  let authToken;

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
  });

  describe('POST /api/racks', () => {
    test('should create a new rack', async () => {
      const rackData = {
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100,
        zone: 'Zone 1'
      };

      const response = await request(app)
        .post('/api/racks')
        .set('Authorization', `Bearer ${authToken}`)
        .send(rackData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.rack.rackNumber).toBe('A-001');
      expect(response.body.data.rack.location).toBe('Warehouse A');
      expect(response.body.data.rack.capacity).toBe(100);
    });

    test('should reject rack creation without authentication', async () => {
      const rackData = {
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      };

      await request(app)
        .post('/api/racks')
        .send(rackData)
        .expect(401);
    });

    test('should reject rack creation without rack number', async () => {
      const rackData = {
        location: 'Warehouse A',
        capacity: 100
      };

      const response = await request(app)
        .post('/api/racks')
        .set('Authorization', `Bearer ${authToken}`)
        .send(rackData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('required');
    });
  });

  describe('GET /api/racks', () => {
    beforeEach(async () => {
      const racks = [
        { rackNumber: 'A-001', zone: 'Zone A', capacity: 100 },
        { rackNumber: 'A-002', zone: 'Zone A', capacity: 200 },
        { rackNumber: 'B-001', zone: 'Zone B', capacity: 150 }
      ];

      for (const rackData of racks) {
        const rack = new Rack(rackData);
        await rack.save();
      }
    });

    test('should get all racks', async () => {
      const response = await request(app)
        .get('/api/racks')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.racks).toHaveLength(3);
    });

    test('should filter racks by zone', async () => {
      const response = await request(app)
        .get('/api/racks?zone=Zone A')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.racks).toHaveLength(2);
      expect(response.body.data.racks.every(rack => rack.zone === 'Zone A')).toBe(true);
    });

    test('should search racks by rack number', async () => {
      const response = await request(app)
        .get('/api/racks?searchTerm=A-001')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.racks).toHaveLength(1);
      expect(response.body.data.racks[0].rackNumber).toBe('A-001');
    });
  });

  describe('GET /api/racks/:id', () => {
    let testRack;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      });
      await testRack.save();
    });

    test('should get rack by rack number', async () => {
      const response = await request(app)
        .get('/api/racks/A-001')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.rack.rackNumber).toBe('A-001');
    });

    test('should get rack by MongoDB ID', async () => {
      const response = await request(app)
        .get(`/api/racks/${testRack._id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.rack.rackNumber).toBe('A-001');
    });

    test('should return 404 for non-existent rack', async () => {
      const response = await request(app)
        .get('/api/racks/NON-EXISTENT')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
    });
  });

  describe('PUT /api/racks/:id', () => {
    let testRack;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      });
      await testRack.save();
    });

    test('should update rack successfully', async () => {
      const updates = {
        location: 'Updated Location',
        capacity: 150
      };

      const response = await request(app)
        .put('/api/racks/A-001')
        .set('Authorization', `Bearer ${authToken}`)
        .send(updates)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.rack.location).toBe('Updated Location');
      expect(response.body.data.rack.capacity).toBe(150);
    });

    test('should reject update with no fields', async () => {
      const response = await request(app)
        .put('/api/racks/A-001')
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toBe('No update fields provided');
    });
  });

  describe('DELETE /api/racks/:id', () => {
    let testRack;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      });
      await testRack.save();
    });

    test('should delete empty rack successfully', async () => {
      const response = await request(app)
        .delete('/api/racks/A-001')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Rack deleted successfully');
    });

    test('should reject deletion of rack with items', async () => {
      // Add an item to the rack
      const testItem = new Item({
        itemId: 'ITEM-001',
        name: 'Test Item',
        quantity: 10,
        rackId: testRack._id,
        createdBy: testUser._id
      });
      await testItem.save();

      const response = await request(app)
        .delete('/api/racks/A-001')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('Cannot delete rack with');
    });
  });

  describe('GET /api/racks/:id/contents', () => {
    let testRack;
    let testItem;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        capacity: 100,
        currentLoad: 10
      });
      await testRack.save();

      testItem = new Item({
        itemId: 'ITEM-001',
        name: 'Test Item',
        quantity: 10,
        rackId: testRack._id,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should get rack contents successfully', async () => {
      const response = await request(app)
        .get('/api/racks/A-001/contents')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.rack.rackNumber).toBe('A-001');
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.items[0].itemId).toBe('ITEM-001');
      expect(response.body.data.summary.totalItems).toBe(1);
      expect(response.body.data.summary.totalQuantity).toBe(10);
    });
  });

  describe('GET /api/racks/:id/validate-capacity/:quantity?', () => {
    let testRack;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        capacity: 100,
        currentLoad: 30
      });
      await testRack.save();
    });

    test('should validate capacity successfully', async () => {
      const response = await request(app)
        .get('/api/racks/A-001/validate-capacity/50')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.validation.canAccommodate).toBe(true);
      expect(response.body.data.validation.currentLoad).toBe(30);
      expect(response.body.data.validation.requestedQuantity).toBe(50);
    });

    test('should detect capacity exceeded', async () => {
      const response = await request(app)
        .get('/api/racks/A-001/validate-capacity/80')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.validation.canAccommodate).toBe(false);
      expect(response.body.data.validation.wouldExceedCapacity).toBe(true);
    });

    test('should reject invalid quantity', async () => {
      const response = await request(app)
        .get('/api/racks/A-001/validate-capacity/invalid')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toBe('Quantity must be a non-negative number');
    });
  });

  describe('GET /api/racks/zone/:zone', () => {
    beforeEach(async () => {
      const racks = [
        { rackNumber: 'A-001', zone: 'Zone A' },
        { rackNumber: 'A-002', zone: 'Zone A' },
        { rackNumber: 'B-001', zone: 'Zone B' }
      ];

      for (const rackData of racks) {
        const rack = new Rack(rackData);
        await rack.save();
      }
    });

    test('should get racks by zone', async () => {
      const response = await request(app)
        .get('/api/racks/zone/Zone A')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.racks).toHaveLength(2);
      expect(response.body.data.zone).toBe('Zone A');
    });
  });

  describe('GET /api/racks/available/:minCapacity?', () => {
    beforeEach(async () => {
      const racks = [
        { rackNumber: 'A-001', capacity: 100, currentLoad: 50 }, // 50 available
        { rackNumber: 'A-002', capacity: 100, currentLoad: 90 }, // 10 available
        { rackNumber: 'A-003', capacity: 100, currentLoad: 100 } // 0 available (full)
      ];

      for (const rackData of racks) {
        const rack = new Rack(rackData);
        await rack.save();
      }
    });

    test('should get available racks with default capacity', async () => {
      const response = await request(app)
        .get('/api/racks/available')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.racks).toHaveLength(2); // Only non-full racks
    });

    test('should get available racks with minimum capacity', async () => {
      const response = await request(app)
        .get('/api/racks/available/20')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.racks).toHaveLength(1); // Only rack with 50 available
      expect(response.body.data.racks[0].rackNumber).toBe('A-001');
    });
  });
});