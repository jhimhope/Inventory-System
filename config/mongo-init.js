// MongoDB initialization script for Docker container
// This script runs when the MongoDB container starts for the first time

// Switch to the inventory system database
db = db.getSiblingDB('inventory_system');

// Create application user with appropriate permissions
db.createUser({
  user: 'inventory_user',
  pwd: 'inventory_password',
  roles: [
    {
      role: 'readWrite',
      db: 'inventory_system'
    }
  ]
});

// Create collections with validation rules
db.createCollection('users', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['username', 'email', 'passwordHash'],
      properties: {
        username: {
          bsonType: 'string',
          minLength: 3,
          maxLength: 50,
          description: 'Username must be a string between 3-50 characters'
        },
        email: {
          bsonType: 'string',
          pattern: '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$',
          description: 'Email must be a valid email address'
        },
        passwordHash: {
          bsonType: 'string',
          minLength: 1,
          description: 'Password hash is required'
        },
        role: {
          bsonType: 'string',
          enum: ['operator', 'manager', 'admin'],
          description: 'Role must be one of: operator, manager, admin'
        },
        isActive: {
          bsonType: 'bool',
          description: 'Active status must be boolean'
        }
      }
    }
  },
  validationLevel: 'strict',
  validationAction: 'error'
});

db.createCollection('items', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['itemId', 'name', 'quantity'],
      properties: {
        itemId: {
          bsonType: 'string',
          minLength: 1,
          description: 'Item ID is required and must be non-empty'
        },
        name: {
          bsonType: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Item name must be between 1-200 characters'
        },
        description: {
          bsonType: 'string',
          maxLength: 1000,
          description: 'Description must be less than 1000 characters'
        },
        quantity: {
          bsonType: 'number',
          minimum: 0,
          description: 'Quantity must be a non-negative number'
        },
        category: {
          bsonType: 'string',
          maxLength: 100,
          description: 'Category must be less than 100 characters'
        }
      }
    }
  },
  validationLevel: 'strict',
  validationAction: 'error'
});

db.createCollection('racks', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['rackNumber'],
      properties: {
        rackNumber: {
          bsonType: 'string',
          minLength: 1,
          maxLength: 50,
          description: 'Rack number is required and must be between 1-50 characters'
        },
        location: {
          bsonType: 'string',
          maxLength: 200,
          description: 'Location must be less than 200 characters'
        },
        capacity: {
          bsonType: 'number',
          minimum: 0,
          description: 'Capacity must be a non-negative number'
        },
        currentLoad: {
          bsonType: 'number',
          minimum: 0,
          description: 'Current load must be a non-negative number'
        },
        zone: {
          bsonType: 'string',
          maxLength: 50,
          description: 'Zone must be less than 50 characters'
        },
        isActive: {
          bsonType: 'bool',
          description: 'Active status must be boolean'
        }
      }
    }
  },
  validationLevel: 'strict',
  validationAction: 'error'
});

db.createCollection('auditlogs', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['action', 'entityType', 'userId', 'timestamp'],
      properties: {
        action: {
          bsonType: 'string',
          enum: ['create', 'update', 'delete', 'login', 'logout', 'import', 'export'],
          description: 'Action must be one of the allowed values'
        },
        entityType: {
          bsonType: 'string',
          enum: ['item', 'rack', 'user', 'report', 'system'],
          description: 'Entity type must be one of the allowed values'
        },
        userId: {
          bsonType: 'objectId',
          description: 'User ID must be a valid ObjectId'
        },
        timestamp: {
          bsonType: 'date',
          description: 'Timestamp must be a valid date'
        },
        ipAddress: {
          bsonType: 'string',
          description: 'IP address must be a string'
        }
      }
    }
  },
  validationLevel: 'strict',
  validationAction: 'error'
});

// Create indexes for optimal performance
print('Creating indexes...');

// Users collection indexes
db.users.createIndex({ username: 1 }, { unique: true });
db.users.createIndex({ email: 1 }, { unique: true });
db.users.createIndex({ createdAt: 1 });
db.users.createIndex({ isActive: 1 });

// Items collection indexes
db.items.createIndex({ itemId: 1 }, { unique: true });
db.items.createIndex({ rackId: 1 });
db.items.createIndex({ category: 1 });
db.items.createIndex({ createdAt: 1 });
db.items.createIndex({ name: 'text', description: 'text' });
db.items.createIndex({ rackId: 1, category: 1 });
db.items.createIndex({ quantity: 1, category: 1 });

// Racks collection indexes
db.racks.createIndex({ rackNumber: 1 }, { unique: true });
db.racks.createIndex({ zone: 1 });
db.racks.createIndex({ isActive: 1 });
db.racks.createIndex({ location: 1 });

// Audit logs collection indexes with TTL
db.auditlogs.createIndex({ timestamp: 1 }, { expireAfterSeconds: 31536000 }); // 1 year TTL
db.auditlogs.createIndex({ userId: 1, timestamp: -1 });
db.auditlogs.createIndex({ entityType: 1, entityId: 1 });
db.auditlogs.createIndex({ action: 1, timestamp: -1 });
db.auditlogs.createIndex({ entityType: 1, action: 1, timestamp: -1 });

print('Database initialization completed successfully!');
print('Collections created: users, items, racks, auditlogs');
print('Indexes created for optimal performance');
print('Validation rules applied to ensure data integrity');