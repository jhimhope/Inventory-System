/**
 * Simple in-memory models for development without MongoDB
 */

const bcrypt = require('bcryptjs');
const { storage } = require('../config/memoryDatabase');

// Simple User model
class User {
  static async findOne(query) {
    const users = storage.users || [];
    return users.find(user => {
      return Object.keys(query).every(key => {
        if (key === 'username' || key === 'email') {
          return user[key] === query[key] || user.username === query[key] || user.email === query[key];
        }
        return user[key] === query[key];
      });
    });
  }
  
  static async create(userData) {
    const users = storage.users || [];
    const id = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newUser = {
      _id: id,
      ...userData,
      createdAt: new Date(),
      isActive: true
    };
    users.push(newUser);
    storage.users = users;
    return newUser;
  }
  
  static async findById(id) {
    const users = storage.users || [];
    return users.find(user => user._id === id);
  }
}

// Simple Item model
class Item {
  static async find(query = {}) {
    const items = storage.items || [];
    if (Object.keys(query).length === 0) {
      return items;
    }
    
    return items.filter(item => {
      return Object.keys(query).every(key => {
        return item[key] === query[key];
      });
    });
  }
  
  static async findById(id) {
    const items = storage.items || [];
    return items.find(item => item._id === id);
  }
  
  static async create(itemData) {
    const items = storage.items || [];
    const id = `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newItem = {
      _id: id,
      itemId: itemData.itemId || id,
      ...itemData,
      createdAt: new Date()
    };
    items.push(newItem);
    storage.items = items;
    return newItem;
  }
  
  static async findByIdAndUpdate(id, update) {
    const items = storage.items || [];
    const index = items.findIndex(item => item._id === id);
    if (index !== -1) {
      Object.assign(items[index], update, { updatedAt: new Date() });
      return items[index];
    }
    return null;
  }
  
  static async findByIdAndDelete(id) {
    const items = storage.items || [];
    const index = items.findIndex(item => item._id === id);
    if (index !== -1) {
      return items.splice(index, 1)[0];
    }
    return null;
  }
}

// Simple Rack model
class Rack {
  static async find(query = {}) {
    const racks = storage.racks || [];
    if (Object.keys(query).length === 0) {
      return racks;
    }
    
    return racks.filter(rack => {
      return Object.keys(query).every(key => {
        return rack[key] === query[key];
      });
    });
  }
  
  static async findById(id) {
    const racks = storage.racks || [];
    return racks.find(rack => rack._id === id);
  }
  
  static async create(rackData) {
    const racks = storage.racks || [];
    const id = `rack_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newRack = {
      _id: id,
      ...rackData,
      currentLoad: 0,
      isActive: true,
      createdAt: new Date()
    };
    racks.push(newRack);
    storage.racks = racks;
    return newRack;
  }
}

// Simple AuditLog model
class AuditLog {
  static async create(logData) {
    const logs = storage.auditLogs || [];
    const id = `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newLog = {
      _id: id,
      ...logData,
      timestamp: new Date()
    };
    logs.push(newLog);
    storage.auditLogs = logs;
    return newLog;
  }
  
  static async find(query = {}) {
    const logs = storage.auditLogs || [];
    let result = logs;
    
    if (Object.keys(query).length > 0) {
      result = logs.filter(log => {
        return Object.keys(query).every(key => {
          return log[key] === query[key];
        });
      });
    }
    
    return {
      populate: () => ({ 
        sort: () => ({ 
          limit: (n) => result.slice(0, n) 
        }) 
      })
    };
  }
}

// Export models based on environment
if (process.env.SKIP_DATABASE === 'true') {
  module.exports = {
    User,
    Item,
    Rack,
    AuditLog
  };
} else {
  // Use real Mongoose models
  module.exports = {
    User: require('./User'),
    Item: require('./Item'),
    Rack: require('./Rack'),
    AuditLog: require('./AuditLog')
  };
}