const request = require('supertest');
const app = require('../src/server');
const User = require('../src/models/User');
const Item = require('../src/models/Item');
const Rack = require('../src/models/Rack');
const authService = require('../src/services/authService');
const fs = require('fs');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

describe('Data Processor Routes', () => {
  let mongoServer;
  let authToken;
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

    // Generate auth token
    const tokens = authService.generateTokens(testUser);
    authToken = tokens.accessToken;
  });

  afterEach(async () => {
    // Clean up uploaded files
    const uploadsDir = 'uploads';
    if (fs.existsSync(uploadsDir)) {
      const files = fs.readdirSync(uploadsDir);
      files.forEach(file => {
        if (file !== '.gitkeep') {
          fs.unlinkSync(path.join(uploadsDir, file));
        }
      });
    }
  });

  describe('POST /api/data/import/csv', () => {
    test('should import CSV file successfully', async () => {
      const csvContent = `name,description,quantity,category
Test Item 1,Description 1,10,Electronics
Test Item 2,Description 2,20,Tools`;

      const response = await request(app)
        .post('/api/data/import/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(csvContent), 'test.csv')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.successful).toBe(2);
      expect(response.body.data.failed).toBe(0);
      expect(response.body.data.format).toBe('CSV');

      // Verify items were created
      const items = await Item.find({});
      expect(items).toHaveLength(2);
    });

    test('should require authentication', async () => {
      const csvContent = 'name,quantity\nTest Item,10';

      await request(app)
        .post('/api/data/import/csv')
        .attach('file', Buffer.from(csvContent), 'test.csv')
        .expect(401);
    });

    test('should require file upload', async () => {
      await request(app)
        .post('/api/data/import/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);
    });

    test('should reject non-CSV files', async () => {
      const txtContent = 'This is not a CSV file';

      await request(app)
        .post('/api/data/import/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(txtContent), 'test.txt')
        .expect(400);
    });

    test('should handle validation errors', async () => {
      const csvContent = `name,description,quantity,category
,Description 1,10,Electronics
Test Item 2,Description 2,-5,Tools`;

      const response = await request(app)
        .post('/api/data/import/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(csvContent), 'test.csv')
        .expect(200);

      expect(response.body.data.successful).toBe(0);
      expect(response.body.data.failed).toBe(2);
      expect(response.body.data.errors).toHaveLength(2);
    });
  });

  describe('POST /api/data/import/json', () => {
    test('should import JSON file successfully', async () => {
      const jsonContent = JSON.stringify([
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
      ]);

      const response = await request(app)
        .post('/api/data/import/json')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(jsonContent), 'test.json')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.successful).toBe(2);
      expect(response.body.data.format).toBe('JSON');

      const items = await Item.find({});
      expect(items).toHaveLength(2);
    });

    test('should handle invalid JSON', async () => {
      const invalidJson = '{ invalid json }';

      const response = await request(app)
        .post('/api/data/import/json')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(invalidJson), 'test.json')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('JSON parsing error');
    });
  });

  describe('GET /api/data/export/csv', () => {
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
      const response = await request(app)
        .get('/api/data/export/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.format).toBe('CSV');
      expect(response.body.data.itemCount).toBe(2);
      expect(response.body.data.fileName).toMatch(/\.csv$/);

      // Verify file was created
      expect(fs.existsSync(response.body.data.filePath)).toBe(true);
    });

    test('should export filtered items', async () => {
      const response = await request(app)
        .get('/api/data/export/csv')
        .query({ category: 'Electronics' })
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.data.itemCount).toBe(1);
    });

    test('should handle empty results', async () => {
      await request(app)
        .get('/api/data/export/csv')
        .query({ category: 'NonExistent' })
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);
    });

    test('should require authentication', async () => {
      await request(app)
        .get('/api/data/export/csv')
        .expect(401);
    });
  });

  describe('GET /api/data/export/json', () => {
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
      const response = await request(app)
        .get('/api/data/export/json')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.format).toBe('JSON');
      expect(response.body.data.itemCount).toBe(1);
      expect(response.body.data.fileName).toMatch(/\.json$/);

      // Verify file content
      const fileContent = fs.readFileSync(response.body.data.filePath, 'utf8');
      const jsonData = JSON.parse(fileContent);
      expect(jsonData.exportInfo.totalItems).toBe(1);
      expect(jsonData.items[0].itemId).toBe('ITEM-001');
    });
  });

  describe('GET /api/data/download/:fileName', () => {
    test('should download existing file', async () => {
      // Create a test file
      const testFileName = 'test-export.csv';
      const testFilePath = path.join('uploads', testFileName);
      const testContent = 'Item ID,Name\nITEM-001,Test Item';
      
      if (!fs.existsSync('uploads')) {
        fs.mkdirSync('uploads', { recursive: true });
      }
      fs.writeFileSync(testFilePath, testContent);

      const response = await request(app)
        .get(`/api/data/download/${testFileName}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toContain(`filename="${testFileName}"`);
      expect(response.text).toBe(testContent);
    });

    test('should return 404 for non-existent file', async () => {
      await request(app)
        .get('/api/data/download/nonexistent.csv')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });

    test('should prevent path traversal attacks', async () => {
      await request(app)
        .get('/api/data/download/../../../etc/passwd')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(403);
    });

    test('should require authentication', async () => {
      await request(app)
        .get('/api/data/download/test.csv')
        .expect(401);
    });
  });

  describe('GET /api/data/progress/:operationId', () => {
    test('should return 404 for non-existent operation', async () => {
      await request(app)
        .get('/api/data/progress/nonexistent')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });

    test('should require authentication', async () => {
      await request(app)
        .get('/api/data/progress/test-operation')
        .expect(401);
    });
  });

  describe('GET /api/data/export/statistics', () => {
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

    test('should return export statistics', async () => {
      const response = await request(app)
        .get('/api/data/export/statistics')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.totalItems).toBe(3);
      expect(response.body.data.totalQuantity).toBe(45);
      expect(response.body.data.averageQuantity).toBe(15);
      expect(response.body.data.categories.Electronics).toBe(2);
      expect(response.body.data.categories.Tools).toBe(1);
    });

    test('should return filtered statistics', async () => {
      const response = await request(app)
        .get('/api/data/export/statistics')
        .query({ category: 'Electronics' })
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.data.totalItems).toBe(2);
      expect(response.body.data.categories.Electronics).toBe(2);
      expect(response.body.data.categories.Tools).toBeUndefined();
    });

    test('should require authentication', async () => {
      await request(app)
        .get('/api/data/export/statistics')
        .expect(401);
    });
  });

  describe('File Upload Validation', () => {
    test('should reject files larger than 10MB', async () => {
      // Create a large buffer (simulate large file)
      const largeBuffer = Buffer.alloc(11 * 1024 * 1024); // 11MB

      await request(app)
        .post('/api/data/import/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', largeBuffer, 'large.csv')
        .expect(400);
    });

    test('should only accept CSV and JSON files', async () => {
      const content = 'test content';

      // Test with .txt file
      await request(app)
        .post('/api/data/import/csv')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(content), 'test.txt')
        .expect(400);

      // Test with .pdf file
      await request(app)
        .post('/api/data/import/json')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(content), 'test.pdf')
        .expect(400);
    });
  });
});