const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { DatabaseConnection } = require('../src/config/database');
const { User, Item, Rack, AuditLog } = require('../src/models');

describe('Database Configuration and Schemas', () => {
  let mongoServer;
  let dbConnection;

  beforeAll(async () => {
    // Start in-memory MongoDB instance
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    
    // Create database connection
    dbConnection = new DatabaseConnection();
    await dbConnection.connect(mongoUri);
  });

  afterAll(async () => {
    // Clean up
    await dbConnection.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    // Clear all collections before each test
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }
  });

  describe('Database Connection', () => {
    test('should connect successfully', () => {
      expect(dbConnection.getConnectionStatus()).toBe(true);
    });

    test('should perform health check', async () => {
      const health = await dbConnection.healthCheck();
      expect(health.status).toBe('connected');
      expect(health.message).toBe('Database connection is healthy');
    });
  });

  describe('User Schema', () => {
    test('should create user with valid data', async () => {
      const userData = {
        username: 'testuser',
        passwordHash: 'password123',
        email: 'test@example.com',
        role: 'operator'
      };

      const user = new User(userData);
      const savedUser = await user.save();

      expect(savedUser.username).toBe('testuser');
      expect(savedUser.email).toBe('test@example.com');
      expect(savedUser.role).toBe('operator');
      expect(savedUser.isActive).toBe(true);
      expect(savedUser.passwordHash).not.toBe('password123'); // Should be hashed
    });

    test('should enforce unique username', async () => {
      const userData = {
        username: 'duplicate',
        passwordHash: 'password123',
        email: 'test1@example.com'
      };

      await new User(userData).save();

      const duplicateUser = new User({
        ...userData,
        email: 'test2@example.com'
      });

      await expect(duplicateUser.save()).rejects.toThrow();
    });

    test('should validate email format', async () => {
      const userData = {
        username: 'testuser',
        passwordHash: 'password123',
        email: 'invalid-email'
      };

      const user = new User(userData);
      await expect(user.save()).rejects.toThrow();
    });
  });

  describe('Item Schema', () => {
    let testUser;

    beforeEach(async () => {
      testUser = await new User({
        username: 'testuser',
        passwordHash: 'password123',
        email: 'test@example.com'
      }).save();
    });

    test('should create item with valid data', async () => {
      const itemData = {
        itemId: 'ITEM-001',
        name: 'Test Item',
        description: 'A test item',
        quantity: 10,
        category: 'Electronics',
        createdBy: testUser._id
      };

      const item = new Item(itemData);
      const savedItem = await item.save();

      expect(savedItem.itemId).toBe('ITEM-001');
      expect(savedItem.name).toBe('Test Item');
      expect(savedItem.quantity).toBe(10);
      expect(savedItem.category).toBe('Electronics');
    });

    test('should enforce non-negative quantity', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: -5,
        createdBy: testUser._id
      };

      const item = new Item(itemData);
      await expect(item.save()).rejects.toThrow();
    });

    test('should generate itemId if not provided', async () => {
      const itemData = {
        name: 'Test Item',
        quantity: 5,
        createdBy: testUser._id
      };

      const item = new Item(itemData);
      const savedItem = await item.save();

      expect(savedItem.itemId).toMatch(/^ITEM-/);
    });
  });

  describe('Rack Schema', () => {
    test('should create rack with valid data', async () => {
      const rackData = {
        rackNumber: 'RACK-A1',
        location: 'Warehouse Section A',
        capacity: 100,
        zone: 'Zone A'
      };

      const rack = new Rack(rackData);
      const savedRack = await rack.save();

      expect(savedRack.rackNumber).toBe('RACK-A1');
      expect(savedRack.location).toBe('Warehouse Section A');
      expect(savedRack.capacity).toBe(100);
      expect(savedRack.currentLoad).toBe(0);
      expect(savedRack.isActive).toBe(true);
    });

    test('should enforce unique rack number', async () => {
      const rackData = {
        rackNumber: 'DUPLICATE-RACK',
        capacity: 50
      };

      await new Rack(rackData).save();

      const duplicateRack = new Rack(rackData);
      await expect(duplicateRack.save()).rejects.toThrow();
    });

    test('should validate currentLoad does not exceed capacity', async () => {
      const rack = new Rack({
        rackNumber: 'RACK-TEST',
        capacity: 10,
        currentLoad: 15
      });

      await expect(rack.save()).rejects.toThrow();
    });
  });

  describe('AuditLog Schema', () => {
    let testUser;

    beforeEach(async () => {
      testUser = await new User({
        username: 'testuser',
        passwordHash: 'password123',
        email: 'test@example.com'
      }).save();
    });

    test('should create audit log entry', async () => {
      const logData = {
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: testUser._id,
        ipAddress: '127.0.0.1',
        changes: { name: 'Test Item' }
      };

      const auditLog = new AuditLog(logData);
      const savedLog = await auditLog.save();

      expect(savedLog.action).toBe('create');
      expect(savedLog.entityType).toBe('item');
      expect(savedLog.userId.toString()).toBe(testUser._id.toString());
      expect(savedLog.success).toBe(true);
    });

    test('should use static logAction method', async () => {
      const actionData = {
        action: 'update',
        entityType: 'rack',
        entityId: new mongoose.Types.ObjectId(),
        userId: testUser._id,
        changes: { capacity: 200 },
        ipAddress: '192.168.1.1'
      };

      const logEntry = await AuditLog.logAction(actionData);

      expect(logEntry.action).toBe('update');
      expect(logEntry.entityType).toBe('rack');
      expect(logEntry.changes.capacity).toBe(200);
    });
  });
});