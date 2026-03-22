/**
 * In-memory database for development without MongoDB
 */

// In-memory storage
const storage = {
  users: [],
  items: [],
  racks: [],
  auditLogs: []
};

// Auto-increment IDs
let nextId = {
  users: 1,
  items: 1,
  racks: 1,
  auditLogs: 1
};

class MemoryDatabase {
  constructor() {
    this.connected = false;
  }

  async connect() {
    this.connected = true;
    console.log('✅ Connected to in-memory database');
    
    // Create default admin user
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash('Password123!', 12);
    
    storage.users.push({
      _id: 'user_1',
      username: 'admin',
      email: 'admin@example.com',
      passwordHash: hashedPassword,
      role: 'admin',
      createdAt: new Date(),
      isActive: true
    });
    
    console.log('✅ Default admin user created (admin/Password123!)');
    return true;
  }

  async disconnect() {
    this.connected = false;
    console.log('✅ Disconnected from in-memory database');
  }

  // Collection-like interface
  collection(name) {
    return {
      find: (query = {}) => {
        const items = storage[name] || [];
        if (Object.keys(query).length === 0) {
          return { toArray: () => Promise.resolve([...items]) };
        }
        
        const filtered = items.filter(item => {
          return Object.keys(query).every(key => {
            if (key === '_id') return item._id === query[key];
            return item[key] === query[key];
          });
        });
        
        return { 
          toArray: () => Promise.resolve(filtered),
          sort: () => ({ toArray: () => Promise.resolve(filtered) }),
          limit: (n) => ({ toArray: () => Promise.resolve(filtered.slice(0, n)) })
        };
      },
      
      findOne: (query) => {
        const items = storage[name] || [];
        return Promise.resolve(items.find(item => {
          return Object.keys(query).every(key => {
            if (key === '_id') return item._id === query[key];
            return item[key] === query[key];
          });
        }));
      },
      
      insertOne: (doc) => {
        const collection = storage[name] || [];
        const id = `${name.slice(0, -1)}_${nextId[name]++}`;
        const newDoc = { _id: id, ...doc, createdAt: new Date() };
        collection.push(newDoc);
        storage[name] = collection;
        return Promise.resolve({ insertedId: id, ops: [newDoc] });
      },
      
      updateOne: (query, update) => {
        const items = storage[name] || [];
        const index = items.findIndex(item => {
          return Object.keys(query).every(key => {
            if (key === '_id') return item._id === query[key];
            return item[key] === query[key];
          });
        });
        
        if (index !== -1) {
          if (update.$set) {
            Object.assign(items[index], update.$set, { updatedAt: new Date() });
          }
          return Promise.resolve({ modifiedCount: 1 });
        }
        return Promise.resolve({ modifiedCount: 0 });
      },
      
      deleteOne: (query) => {
        const items = storage[name] || [];
        const index = items.findIndex(item => {
          return Object.keys(query).every(key => {
            if (key === '_id') return item._id === query[key];
            return item[key] === query[key];
          });
        });
        
        if (index !== -1) {
          items.splice(index, 1);
          return Promise.resolve({ deletedCount: 1 });
        }
        return Promise.resolve({ deletedCount: 0 });
      }
    };
  }

  // Admin interface
  admin() {
    return {
      ping: () => Promise.resolve({ ok: 1 })
    };
  }
}

// Mock mongoose for compatibility
const mockMongoose = {
  connection: {
    readyState: 1,
    host: 'memory',
    port: 0,
    name: 'memory_db',
    db: new MemoryDatabase()
  },
  
  connect: async () => {
    await mockMongoose.connection.db.connect();
    return mockMongoose.connection;
  },
  
  disconnect: async () => {
    await mockMongoose.connection.db.disconnect();
  }
};

module.exports = {
  MemoryDatabase,
  mockMongoose,
  storage
};