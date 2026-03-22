/**
 * Input Validation Tests
 * Tests the comprehensive validation system
 */

const { validateRequest } = require('../src/middleware/errorHandler');
const { authSchemas, itemSchemas } = require('../src/utils/validation');

describe('Input Validation System', () => {
  describe('Validation Rules Engine', () => {
    test('should validate required fields', () => {
      const validationRules = {
        body: {
          name: { required: true, type: 'string' },
          age: { required: true, type: 'number' }
        }
      };

      const middleware = validateRequest(validationRules);
      
      const req = { body: { name: 'John' } }; // Missing age
      const res = {};
      let nextCalled = false;
      let error = null;
      
      const next = (err) => {
        nextCalled = true;
        error = err;
      };

      middleware(req, res, next);

      expect(nextCalled).toBe(true);
      expect(error).toBeDefined();
      expect(error.name).toBe('ValidationError');
      expect(error.errors).toBeDefined();
    });

    test('should validate data types', () => {
      const validationRules = {
        body: {
          name: { required: true, type: 'string' },
          age: { required: true, type: 'number' }
        }
      };

      const middleware = validateRequest(validationRules);
      
      const req = { body: { name: 'John', age: 'not-a-number' } };
      const res = {};
      let error = null;
      
      const next = (err) => { error = err; };

      middleware(req, res, next);

      expect(error).toBeDefined();
      expect(error.name).toBe('ValidationError');
    });

    test('should validate string length constraints', () => {
      const validationRules = {
        body: {
          name: { required: true, type: 'string', minLength: 3, maxLength: 10 }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test too short
      let req = { body: { name: 'Jo' } };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test too long
      req = { body: { name: 'ThisNameIsTooLong' } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test valid length
      req = { body: { name: 'ValidName' } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();
    });

    test('should validate number ranges', () => {
      const validationRules = {
        body: {
          quantity: { required: true, type: 'number', min: 0, max: 100, integer: true }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test below minimum
      let req = { body: { quantity: -5 } };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test above maximum
      req = { body: { quantity: 150 } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test non-integer
      req = { body: { quantity: 5.5 } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test valid value
      req = { body: { quantity: 50 } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();
    });

    test('should validate email format', () => {
      const validationRules = {
        body: {
          email: { required: true, type: 'email' }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test invalid email
      let req = { body: { email: 'invalid-email' } };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test valid email
      req = { body: { email: 'test@example.com' } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();
    });

    test('should validate ObjectId format', () => {
      const validationRules = {
        params: {
          id: { required: true, type: 'objectId' }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test invalid ObjectId
      let req = { params: { id: 'invalid-id' }, body: {}, query: {} };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test valid ObjectId
      req = { params: { id: '507f1f77bcf86cd799439011' }, body: {}, query: {} };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();
    });

    test('should validate enum values', () => {
      const validationRules = {
        body: {
          role: { required: true, type: 'string', enum: ['admin', 'user', 'guest'] }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test invalid enum value
      let req = { body: { role: 'invalid-role' } };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test valid enum value
      req = { body: { role: 'admin' } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();
    });

    test('should validate custom validation functions', () => {
      const validationRules = {
        body: {
          password: { 
            required: true, 
            type: 'string',
            validate: (value) => {
              if (value.length < 8) return 'Password must be at least 8 characters';
              if (!/[A-Z]/.test(value)) return 'Password must contain uppercase letter';
              return true;
            }
          }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test failing custom validation
      let req = { body: { password: 'weak' } };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();

      // Test passing custom validation
      req = { body: { password: 'StrongPassword123' } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();
    });

    test('should handle optional fields correctly', () => {
      const validationRules = {
        body: {
          name: { required: true, type: 'string' },
          description: { required: false, type: 'string', maxLength: 100 }
        }
      };

      const middleware = validateRequest(validationRules);
      
      // Test without optional field
      let req = { body: { name: 'Test' } };
      let res = {};
      let error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();

      // Test with valid optional field
      req = { body: { name: 'Test', description: 'Valid description' } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeUndefined();

      // Test with invalid optional field
      req = { body: { name: 'Test', description: 'A'.repeat(150) } };
      error = null;
      
      middleware(req, res, (err) => { error = err; });
      expect(error).toBeDefined();
    });
  });

  describe('Schema Definitions', () => {
    test('should have valid auth schemas', () => {
      expect(authSchemas.login).toBeDefined();
      expect(authSchemas.register).toBeDefined();
      expect(authSchemas.refresh).toBeDefined();
      
      // Test login schema structure
      expect(authSchemas.login.body.identifier).toBeDefined();
      expect(authSchemas.login.body.password).toBeDefined();
      expect(authSchemas.login.body.identifier.required).toBe(true);
      expect(authSchemas.login.body.password.required).toBe(true);
    });

    test('should have valid item schemas', () => {
      expect(itemSchemas.create).toBeDefined();
      expect(itemSchemas.update).toBeDefined();
      expect(itemSchemas.search).toBeDefined();
      expect(itemSchemas.assignRack).toBeDefined();
      expect(itemSchemas.updateQuantity).toBeDefined();
      
      // Test create schema structure
      expect(itemSchemas.create.body.name).toBeDefined();
      expect(itemSchemas.create.body.quantity).toBeDefined();
      expect(itemSchemas.create.body.name.required).toBe(true);
      expect(itemSchemas.create.body.quantity.required).toBe(true);
    });

    test('should validate password complexity in register schema', () => {
      const passwordValidation = authSchemas.register.body.password.validate;
      
      expect(typeof passwordValidation).toBe('function');
      
      // Test weak passwords
      expect(passwordValidation('weak')).not.toBe(true);
      expect(passwordValidation('nouppercase123!')).not.toBe(true);
      expect(passwordValidation('NOLOWERCASE123!')).not.toBe(true);
      expect(passwordValidation('NoNumbers!')).not.toBe(true);
      expect(passwordValidation('NoSpecialChars123')).not.toBe(true);
      
      // Test strong password
      expect(passwordValidation('StrongPassword123!')).toBe(true);
    });

    test('should validate item metadata in create schema', () => {
      const metadataValidation = itemSchemas.create.body.metadata.validate;
      
      expect(typeof metadataValidation).toBe('function');
      
      // Test invalid metadata
      expect(metadataValidation({ weight: -5 })).not.toBe(true);
      expect(metadataValidation({ value: -100 })).not.toBe(true);
      expect(metadataValidation({ dimensions: { length: -1 } })).not.toBe(true);
      
      // Test valid metadata
      expect(metadataValidation({ 
        weight: 10.5, 
        value: 99.99,
        dimensions: { length: 10, width: 5, height: 3 }
      })).toBe(true);
    });
  });

  describe('Validation Patterns', () => {
    const { patterns } = require('../src/utils/validation');

    test('should have valid email pattern', () => {
      expect(patterns.email.test('test@example.com')).toBe(true);
      expect(patterns.email.test('user.name+tag@domain.co.uk')).toBe(true);
      expect(patterns.email.test('invalid-email')).toBe(false);
      expect(patterns.email.test('@domain.com')).toBe(false);
    });

    test('should have valid ObjectId pattern', () => {
      expect(patterns.objectId.test('507f1f77bcf86cd799439011')).toBe(true);
      expect(patterns.objectId.test('507F1F77BCF86CD799439011')).toBe(true);
      expect(patterns.objectId.test('invalid-id')).toBe(false);
      expect(patterns.objectId.test('507f1f77bcf86cd79943901')).toBe(false); // Too short
    });

    test('should have valid rack number pattern', () => {
      expect(patterns.rackNumber.test('A1')).toBe(true);
      expect(patterns.rackNumber.test('RACK123')).toBe(true);
      expect(patterns.rackNumber.test('B2C3D4')).toBe(true);
      expect(patterns.rackNumber.test('rack-123')).toBe(false); // Contains hyphen
      expect(patterns.rackNumber.test('A'.repeat(11))).toBe(false); // Too long
    });

    test('should have valid item ID pattern', () => {
      expect(patterns.itemId.test('ITEM-123')).toBe(true);
      expect(patterns.itemId.test('ITEM_456')).toBe(true);
      expect(patterns.itemId.test('ABC123DEF')).toBe(true);
      expect(patterns.itemId.test('item with spaces')).toBe(false);
      expect(patterns.itemId.test('A'.repeat(51))).toBe(false); // Too long
    });
  });
});