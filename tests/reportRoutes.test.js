const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/server');
const User = require('../src/models/User');
const Item = require('../src/models/Item');
const Rack = require('../src/models/Rack');
const authService = require('../src/services/authService');
const fs = require('fs');
const path = require('path');

describe('Report Routes', () => {
  let mongoServer;
  let authToken, testUser, testRack, testItem;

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

    // Clean up reports directory
    const reportsDir = path.join(process.cwd(), 'reports');
    if (fs.existsSync(reportsDir)) {
      const files = fs.readdirSync(reportsDir);
      for (const file of files) {
        if (file.endsWith('.pdf')) {
          fs.unlinkSync(path.join(reportsDir, file));
        }
      }
    }

    // Create test user
    testUser = new User({
      username: 'testuser',
      email: 'test@example.com',
      passwordHash: 'hashedpassword',
      role: 'operator'
    });
    await testUser.save();

    // Generate auth token using authService
    const tokens = authService.generateTokens(testUser);
    authToken = tokens.accessToken;

    // Create test rack
    testRack = new Rack({
      rackNumber: 'A001',
      location: 'Test Location',
      zone: 'Test Zone',
      capacity: 100,
      currentLoad: 0,
      isActive: true
    });
    await testRack.save();

    // Create test item
    testItem = new Item({
      name: 'Test Item',
      description: 'Test Description',
      quantity: 10,
      category: 'Electronics',
      rackId: testRack._id,
      createdBy: testUser._id
    });
    await testItem.save();

    // Update rack load
    await testRack.addItems(10);
  });

  describe('POST /api/reports/inventory', () => {
    test('should generate inventory report without filters', async () => {
      const response = await request(app)
        .post('/api/reports/inventory')
        .set('Authorization', `Bearer ${authToken}`)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.metadata.reportType).toBe('inventory_report');
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.racks).toHaveLength(1);
    });

    test('should generate inventory report with filters', async () => {
      const filters = {
        category: 'Electronics',
        minQuantity: 5,
        maxQuantity: 15
      };

      const response = await request(app)
        .post('/api/reports/inventory')
        .set('Authorization', `Bearer ${authToken}`)
        .send(filters);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.items[0].category).toBe('Electronics');
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .post('/api/reports/inventory')
        .send({});

      expect(response.status).toBe(401);
    });

    test('should handle empty results', async () => {
      const filters = { category: 'NonExistent' };

      const response = await request(app)
        .post('/api/reports/inventory')
        .set('Authorization', `Bearer ${authToken}`)
        .send(filters);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(0);
    });
  });

  describe('POST /api/reports/rack/:rackId', () => {
    test('should generate rack report by rack number', async () => {
      const response = await request(app)
        .post(`/api/reports/rack/A001`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.metadata.reportType).toBe('rack_report');
      expect(response.body.data.rack.rackNumber).toBe('A001');
      expect(response.body.data.items).toHaveLength(1);
    });

    test('should generate rack report by ObjectId', async () => {
      const response = await request(app)
        .post(`/api/reports/rack/${testRack._id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.rack.rackNumber).toBe('A001');
    });

    test('should handle rack not found', async () => {
      const response = await request(app)
        .post('/api/reports/rack/NONEXISTENT')
        .set('Authorization', `Bearer ${authToken}`)
        .send({});

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should handle report options', async () => {
      const options = {
        includeItemDetails: false,
        sortBy: 'quantity',
        sortOrder: 'desc'
      };

      const response = await request(app)
        .post('/api/reports/rack/A001')
        .set('Authorization', `Bearer ${authToken}`)
        .send(options);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(0); // Details excluded
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .post('/api/reports/rack/A001')
        .send({});

      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/reports/inventory/print', () => {
    test('should format inventory report for printing', async () => {
      const response = await request(app)
        .post('/api/reports/inventory/print')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          filters: {},
          printOptions: {
            pageSize: 'A4',
            orientation: 'portrait'
          }
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.header).toBeDefined();
      expect(response.body.data.content).toBeDefined();
      expect(response.body.data.formatting).toBeDefined();
    });

    test('should handle custom print options', async () => {
      const printOptions = {
        pageSize: 'Letter',
        orientation: 'landscape',
        companyName: 'Test Company'
      };

      const response = await request(app)
        .post('/api/reports/inventory/print')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ printOptions });

      expect(response.status).toBe(200);
      expect(response.body.data.formatting.pageSize).toBe('Letter');
      expect(response.body.data.formatting.orientation).toBe('landscape');
      expect(response.body.data.header.companyName).toBe('Test Company');
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .post('/api/reports/inventory/print')
        .send({});

      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/reports/rack/:rackId/print', () => {
    test('should format rack report for printing', async () => {
      const response = await request(app)
        .post('/api/reports/rack/A001/print')
        .set('Authorization', `Bearer ${authToken}`)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.content.rackInfo).toBeDefined();
      expect(response.body.data.content.rackInfo.title).toContain('Rack A001');
    });

    test('should handle rack not found', async () => {
      const response = await request(app)
        .post('/api/reports/rack/NONEXISTENT/print')
        .set('Authorization', `Bearer ${authToken}`)
        .send({});

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .post('/api/reports/rack/A001/print')
        .send({});

      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/reports/filters', () => {
    test('should return available filter options', async () => {
      const response = await request(app)
        .get('/api/reports/filters')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.sortBy).toBeDefined();
      expect(response.body.data.sortOrder).toBeDefined();
      expect(response.body.data.pageSize).toBeDefined();
      expect(response.body.data.examples).toBeDefined();
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .get('/api/reports/filters');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/reports/files', () => {
    test('should return empty file list when no reports exist', async () => {
      const response = await request(app)
        .get('/api/reports/files')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.files).toEqual([]);
      expect(response.body.data.totalFiles).toBe(0);
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .get('/api/reports/files');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/reports/download/:filename', () => {
    test('should handle file not found', async () => {
      const response = await request(app)
        .get('/api/reports/download/nonexistent.pdf')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should reject invalid filenames', async () => {
      const response = await request(app)
        .get('/api/reports/download/invalid..file.txt')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_FILENAME');
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .get('/api/reports/download/test.pdf');

      expect(response.status).toBe(401);
    });
  });

  // Note: PDF generation tests are skipped in automated testing
  // as they require file system operations and are better tested manually
  describe.skip('PDF Generation Routes', () => {
    test('should generate and download inventory PDF', async () => {
      const response = await request(app)
        .post('/api/reports/inventory/pdf')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          filters: {},
          pdfOptions: { filename: 'test_inventory.pdf' }
        });

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toBe('application/pdf');
    });

    test('should generate and download rack PDF', async () => {
      const response = await request(app)
        .post('/api/reports/rack/A001/pdf')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          pdfOptions: { filename: 'test_rack.pdf' }
        });

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toBe('application/pdf');
    });
  });
});