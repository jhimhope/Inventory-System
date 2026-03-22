const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const rackService = require('../src/services/rackService');
const Rack = require('../src/models/Rack');
const Item = require('../src/models/Item');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');

describe('RackService', () => {
  let mongoServer;
  let testUser;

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
    await Rack.deleteMany({});
    await Item.deleteMany({});
    await User.deleteMany({});
    await AuditLog.deleteMany({});

    // Create test user
    testUser = new User({
      username: 'testuser',
      passwordHash: 'hashedpassword',
      email: 'test@example.com',
      role: 'operator'
    });
    await testUser.save();
  });

  describe('createRack', () => {
    test('should create a rack with valid data', async () => {
      const rackData = {
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100,
        zone: 'Zone 1'
      };

      const result = await rackService.createRack(rackData, testUser._id);

      expect(result.success).toBe(true);
      expect(result.rack.rackNumber).toBe('A-001');
      expect(result.rack.location).toBe('Warehouse A');
      expect(result.rack.capacity).toBe(100);
      expect(result.rack.zone).toBe('Zone 1');
      expect(result.rack.currentLoad).toBe(0);
      expect(result.rack.isActive).toBe(true);
    });

    test('should reject rack creation without rack number', async () => {
      const rackData = {
        location: 'Warehouse A',
        capacity: 100
      };

      const result = await rackService.createRack(rackData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack number is required');
    });

    test('should reject duplicate rack numbers', async () => {
      const rackData = {
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      };

      // Create first rack
      await rackService.createRack(rackData, testUser._id);

      // Try to create duplicate
      const result = await rackService.createRack(rackData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack number already exists');
    });

    test('should reject invalid capacity', async () => {
      const rackData = {
        rackNumber: 'A-001',
        capacity: -5
      };

      const result = await rackService.createRack(rackData, testUser._id);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Capacity must be a positive integer');
    });
  });

  describe('getRack', () => {
    test('should retrieve rack by rack number', async () => {
      const rack = new Rack({
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      });
      await rack.save();

      const result = await rackService.getRack('A-001');

      expect(result.success).toBe(true);
      expect(result.rack.rackNumber).toBe('A-001');
    });

    test('should retrieve rack by MongoDB ID', async () => {
      const rack = new Rack({
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      });
      await rack.save();

      const result = await rackService.getRack(rack._id.toString());

      expect(result.success).toBe(true);
      expect(result.rack.rackNumber).toBe('A-001');
    });

    test('should return error for non-existent rack', async () => {
      const result = await rackService.getRack('NON-EXISTENT');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack not found');
    });
  });

  describe('assignItemToRack', () => {
    let testRack;
    let testItem;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        location: 'Warehouse A',
        capacity: 100
      });
      await testRack.save();

      testItem = new Item({
        itemId: 'ITEM-001',
        name: 'Test Item',
        quantity: 10,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should assign item to rack successfully', async () => {
      const result = await rackService.assignItemToRack(
        testItem.itemId,
        testRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(true);
      expect(result.item.rackId._id.toString()).toBe(testRack._id.toString());
      expect(result.message).toContain('assigned to rack A-001 successfully');

      // Check rack load was updated
      const updatedRack = await Rack.findById(testRack._id);
      expect(updatedRack.currentLoad).toBe(10);
    });

    test('should reject assignment to non-existent rack', async () => {
      const result = await rackService.assignItemToRack(
        testItem.itemId,
        'NON-EXISTENT',
        testUser._id
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack not found');
    });

    test('should reject assignment of non-existent item', async () => {
      const result = await rackService.assignItemToRack(
        'NON-EXISTENT',
        testRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item not found');
    });

    test('should reject assignment when rack capacity exceeded', async () => {
      // Create a rack with small capacity
      const smallRack = new Rack({
        rackNumber: 'SMALL-001',
        capacity: 5
      });
      await smallRack.save();

      const result = await rackService.assignItemToRack(
        testItem.itemId,
        smallRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Insufficient rack capacity');
    });

    test('should reject assignment to inactive rack', async () => {
      testRack.isActive = false;
      await testRack.save();

      const result = await rackService.assignItemToRack(
        testItem.itemId,
        testRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Cannot assign item to inactive rack');
    });
  });

  describe('moveItem', () => {
    let sourceRack;
    let targetRack;
    let testItem;

    beforeEach(async () => {
      sourceRack = new Rack({
        rackNumber: 'SOURCE-001',
        capacity: 100,
        currentLoad: 10
      });
      await sourceRack.save();

      targetRack = new Rack({
        rackNumber: 'TARGET-001',
        capacity: 100
      });
      await targetRack.save();

      testItem = new Item({
        itemId: 'ITEM-001',
        name: 'Test Item',
        quantity: 10,
        rackId: sourceRack._id,
        createdBy: testUser._id
      });
      await testItem.save();
    });

    test('should move item between racks successfully', async () => {
      const result = await rackService.moveItem(
        testItem.itemId,
        targetRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(true);
      expect(result.item.rackId._id.toString()).toBe(targetRack._id.toString());
      expect(result.message).toContain('moved from rack SOURCE-001 to TARGET-001');

      // Check rack loads were updated
      const updatedSourceRack = await Rack.findById(sourceRack._id);
      const updatedTargetRack = await Rack.findById(targetRack._id);
      expect(updatedSourceRack.currentLoad).toBe(0);
      expect(updatedTargetRack.currentLoad).toBe(10);
    });

    test('should reject move when item not assigned to any rack', async () => {
      testItem.rackId = null;
      await testItem.save();

      const result = await rackService.moveItem(
        testItem.itemId,
        targetRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item is not currently assigned to any rack');
    });

    test('should reject move to same rack', async () => {
      const result = await rackService.moveItem(
        testItem.itemId,
        sourceRack.rackNumber,
        testUser._id
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Item is already in the destination rack');
    });
  });

  describe('validateRackCapacity', () => {
    let testRack;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        capacity: 100,
        currentLoad: 30
      });
      await testRack.save();
    });

    test('should validate capacity correctly', async () => {
      const result = await rackService.validateRackCapacity(testRack.rackNumber, 50);

      expect(result.success).toBe(true);
      expect(result.validation.canAccommodate).toBe(true);
      expect(result.validation.currentLoad).toBe(30);
      expect(result.validation.capacity).toBe(100);
      expect(result.validation.availableCapacity).toBe(70);
      expect(result.validation.requestedQuantity).toBe(50);
    });

    test('should detect capacity exceeded', async () => {
      const result = await rackService.validateRackCapacity(testRack.rackNumber, 80);

      expect(result.success).toBe(true);
      expect(result.validation.canAccommodate).toBe(false);
      expect(result.validation.wouldExceedCapacity).toBe(true);
    });

    test('should reject validation for inactive rack', async () => {
      testRack.isActive = false;
      await testRack.save();

      const result = await rackService.validateRackCapacity(testRack.rackNumber, 10);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rack is inactive');
    });
  });

  describe('getRackContents', () => {
    let testRack;
    let testItem1;
    let testItem2;

    beforeEach(async () => {
      testRack = new Rack({
        rackNumber: 'A-001',
        capacity: 100,
        currentLoad: 25
      });
      await testRack.save();

      testItem1 = new Item({
        itemId: 'ITEM-001',
        name: 'Test Item 1',
        quantity: 10,
        rackId: testRack._id,
        createdBy: testUser._id
      });
      await testItem1.save();

      testItem2 = new Item({
        itemId: 'ITEM-002',
        name: 'Test Item 2',
        quantity: 15,
        rackId: testRack._id,
        createdBy: testUser._id
      });
      await testItem2.save();
    });

    test('should get rack contents successfully', async () => {
      const result = await rackService.getRackContents(testRack.rackNumber);

      expect(result.success).toBe(true);
      expect(result.rack.rackNumber).toBe('A-001');
      expect(result.items).toHaveLength(2);
      expect(result.summary.totalItems).toBe(2);
      expect(result.summary.totalQuantity).toBe(25);
      expect(result.summary.recordedLoad).toBe(25);
      expect(result.summary.loadDiscrepancy).toBe(false);
    });

    test('should detect load discrepancy', async () => {
      // Manually set incorrect load
      testRack.currentLoad = 20;
      await testRack.save();

      const result = await rackService.getRackContents(testRack.rackNumber);

      expect(result.success).toBe(true);
      expect(result.summary.totalQuantity).toBe(25);
      expect(result.summary.recordedLoad).toBe(20);
      expect(result.summary.loadDiscrepancy).toBe(true);
    });
  });

  describe('searchRacks', () => {
    beforeEach(async () => {
      const racks = [
        { rackNumber: 'A-001', zone: 'Zone A', capacity: 100, currentLoad: 50 },
        { rackNumber: 'A-002', zone: 'Zone A', capacity: 200, currentLoad: 100 },
        { rackNumber: 'B-001', zone: 'Zone B', capacity: 150, currentLoad: 75 },
        { rackNumber: 'B-002', zone: 'Zone B', capacity: 100, currentLoad: 0, isActive: false }
      ];

      for (const rackData of racks) {
        const rack = new Rack(rackData);
        await rack.save();
      }
    });

    test('should search racks by zone', async () => {
      const result = await rackService.searchRacks({ zone: 'Zone A' });

      expect(result.success).toBe(true);
      expect(result.racks).toHaveLength(2);
      expect(result.racks.every(rack => rack.zone === 'Zone A')).toBe(true);
    });

    test('should filter by active status', async () => {
      const result = await rackService.searchRacks({ isActive: true });

      expect(result.success).toBe(true);
      expect(result.racks).toHaveLength(3);
      expect(result.racks.every(rack => rack.isActive === true)).toBe(true);
    });

    test('should filter by capacity range', async () => {
      const result = await rackService.searchRacks({ 
        minCapacity: 150, 
        maxCapacity: 200 
      });

      expect(result.success).toBe(true);
      expect(result.racks).toHaveLength(2);
      expect(result.racks.every(rack => rack.capacity >= 150 && rack.capacity <= 200)).toBe(true);
    });

    test('should search by rack number', async () => {
      const result = await rackService.searchRacks({ searchTerm: 'A-001' });

      expect(result.success).toBe(true);
      expect(result.racks).toHaveLength(1);
      expect(result.racks[0].rackNumber).toBe('A-001');
    });
  });
});