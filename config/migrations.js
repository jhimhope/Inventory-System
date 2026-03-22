/**
 * Database migration system for the Inventory System
 * Handles schema updates, data migrations, and index management
 */

const mongoose = require('mongoose');
const { getConfig } = require('./environments');

class MigrationManager {
  constructor() {
    this.migrations = new Map();
    this.migrationCollection = 'migrations';
  }

  /**
   * Register a migration
   * @param {string} version - Migration version (e.g., '1.0.0', '1.1.0')
   * @param {string} description - Migration description
   * @param {Function} up - Function to apply migration
   * @param {Function} down - Function to rollback migration
   */
  register(version, description, up, down = null) {
    this.migrations.set(version, {
      version,
      description,
      up,
      down,
      timestamp: new Date()
    });
  }

  /**
   * Run all pending migrations
   * @returns {Promise<Array>} Applied migrations
   */
  async migrate() {
    const appliedMigrations = await this.getAppliedMigrations();
    const pendingMigrations = this.getPendingMigrations(appliedMigrations);
    
    console.log(`Found ${pendingMigrations.length} pending migrations`);
    
    const results = [];
    
    for (const migration of pendingMigrations) {
      try {
        console.log(`Applying migration ${migration.version}: ${migration.description}`);
        
        const startTime = Date.now();
        await migration.up();
        const duration = Date.now() - startTime;
        
        await this.recordMigration(migration.version, migration.description, duration);
        
        results.push({
          version: migration.version,
          description: migration.description,
          status: 'success',
          duration
        });
        
        console.log(`✓ Migration ${migration.version} completed in ${duration}ms`);
      } catch (error) {
        console.error(`✗ Migration ${migration.version} failed:`, error.message);
        
        results.push({
          version: migration.version,
          description: migration.description,
          status: 'failed',
          error: error.message
        });
        
        throw new Error(`Migration ${migration.version} failed: ${error.message}`);
      }
    }
    
    return results;
  }

  /**
   * Rollback to a specific migration version
   * @param {string} targetVersion - Version to rollback to
   * @returns {Promise<Array>} Rolled back migrations
   */
  async rollback(targetVersion) {
    const appliedMigrations = await this.getAppliedMigrations();
    const migrationsToRollback = appliedMigrations
      .filter(m => this.compareVersions(m.version, targetVersion) > 0)
      .sort((a, b) => this.compareVersions(b.version, a.version)); // Descending order
    
    console.log(`Rolling back ${migrationsToRollback.length} migrations to version ${targetVersion}`);
    
    const results = [];
    
    for (const appliedMigration of migrationsToRollback) {
      const migration = this.migrations.get(appliedMigration.version);
      
      if (!migration || !migration.down) {
        throw new Error(`Cannot rollback migration ${appliedMigration.version}: no rollback function defined`);
      }
      
      try {
        console.log(`Rolling back migration ${migration.version}: ${migration.description}`);
        
        const startTime = Date.now();
        await migration.down();
        const duration = Date.now() - startTime;
        
        await this.removeMigrationRecord(migration.version);
        
        results.push({
          version: migration.version,
          description: migration.description,
          status: 'rolled_back',
          duration
        });
        
        console.log(`✓ Migration ${migration.version} rolled back in ${duration}ms`);
      } catch (error) {
        console.error(`✗ Rollback ${migration.version} failed:`, error.message);
        
        results.push({
          version: migration.version,
          description: migration.description,
          status: 'rollback_failed',
          error: error.message
        });
        
        throw new Error(`Rollback ${migration.version} failed: ${error.message}`);
      }
    }
    
    return results;
  }

  /**
   * Get list of applied migrations from database
   * @returns {Promise<Array>}
   */
  async getAppliedMigrations() {
    try {
      const db = mongoose.connection.db;
      const collection = db.collection(this.migrationCollection);
      
      return await collection
        .find({})
        .sort({ appliedAt: 1 })
        .toArray();
    } catch (error) {
      // If collection doesn't exist, return empty array
      return [];
    }
  }

  /**
   * Get pending migrations
   * @param {Array} appliedMigrations - Already applied migrations
   * @returns {Array} Pending migrations
   */
  getPendingMigrations(appliedMigrations) {
    const appliedVersions = new Set(appliedMigrations.map(m => m.version));
    
    return Array.from(this.migrations.values())
      .filter(migration => !appliedVersions.has(migration.version))
      .sort((a, b) => this.compareVersions(a.version, b.version));
  }

  /**
   * Record successful migration in database
   * @param {string} version - Migration version
   * @param {string} description - Migration description
   * @param {number} duration - Execution duration in ms
   */
  async recordMigration(version, description, duration) {
    const db = mongoose.connection.db;
    const collection = db.collection(this.migrationCollection);
    
    await collection.insertOne({
      version,
      description,
      appliedAt: new Date(),
      duration
    });
  }

  /**
   * Remove migration record from database
   * @param {string} version - Migration version
   */
  async removeMigrationRecord(version) {
    const db = mongoose.connection.db;
    const collection = db.collection(this.migrationCollection);
    
    await collection.deleteOne({ version });
  }

  /**
   * Compare version strings (semantic versioning)
   * @param {string} version1 - First version
   * @param {string} version2 - Second version
   * @returns {number} -1, 0, or 1
   */
  compareVersions(version1, version2) {
    const v1Parts = version1.split('.').map(Number);
    const v2Parts = version2.split('.').map(Number);
    
    for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
      const v1Part = v1Parts[i] || 0;
      const v2Part = v2Parts[i] || 0;
      
      if (v1Part < v2Part) return -1;
      if (v1Part > v2Part) return 1;
    }
    
    return 0;
  }

  /**
   * Get migration status
   * @returns {Promise<Object>}
   */
  async getStatus() {
    const appliedMigrations = await this.getAppliedMigrations();
    const pendingMigrations = this.getPendingMigrations(appliedMigrations);
    
    return {
      totalMigrations: this.migrations.size,
      appliedCount: appliedMigrations.length,
      pendingCount: pendingMigrations.length,
      applied: appliedMigrations.map(m => ({
        version: m.version,
        description: m.description,
        appliedAt: m.appliedAt,
        duration: m.duration
      })),
      pending: pendingMigrations.map(m => ({
        version: m.version,
        description: m.description
      }))
    };
  }
}

// Create migration manager instance
const migrationManager = new MigrationManager();

// Register initial migrations
migrationManager.register(
  '1.0.0',
  'Initial database setup with indexes and constraints',
  async () => {
    const db = mongoose.connection.db;
    
    // Create indexes for Users collection
    await db.collection('users').createIndexes([
      { key: { username: 1 }, unique: true },
      { key: { email: 1 }, unique: true },
      { key: { createdAt: 1 } }
    ]);
    
    // Create indexes for Items collection
    await db.collection('items').createIndexes([
      { key: { itemId: 1 }, unique: true },
      { key: { rackId: 1 } },
      { key: { category: 1 } },
      { key: { createdAt: 1 } },
      { key: { name: 'text', description: 'text' } } // Text search
    ]);
    
    // Create indexes for Racks collection
    await db.collection('racks').createIndexes([
      { key: { rackNumber: 1 }, unique: true },
      { key: { zone: 1 } },
      { key: { isActive: 1 } }
    ]);
    
    // Create indexes for AuditLog collection
    await db.collection('auditlogs').createIndexes([
      { key: { timestamp: 1 } },
      { key: { userId: 1 } },
      { key: { entityType: 1, entityId: 1 } },
      { key: { action: 1 } },
      { key: { timestamp: 1 }, expireAfterSeconds: 365 * 24 * 60 * 60 } // Auto-expire after 1 year
    ]);
    
    console.log('✓ Database indexes created successfully');
  },
  async () => {
    const db = mongoose.connection.db;
    
    // Drop indexes (rollback)
    await db.collection('users').dropIndexes();
    await db.collection('items').dropIndexes();
    await db.collection('racks').dropIndexes();
    await db.collection('auditlogs').dropIndexes();
    
    console.log('✓ Database indexes dropped');
  }
);

migrationManager.register(
  '1.1.0',
  'Add performance optimization indexes',
  async () => {
    const db = mongoose.connection.db;
    
    // Compound indexes for better query performance
    await db.collection('items').createIndexes([
      { key: { rackId: 1, category: 1 } },
      { key: { createdBy: 1, createdAt: -1 } },
      { key: { quantity: 1, category: 1 } }
    ]);
    
    // Audit log performance indexes
    await db.collection('auditlogs').createIndexes([
      { key: { userId: 1, timestamp: -1 } },
      { key: { entityType: 1, action: 1, timestamp: -1 } }
    ]);
    
    console.log('✓ Performance optimization indexes created');
  },
  async () => {
    const db = mongoose.connection.db;
    
    // Drop specific indexes
    await db.collection('items').dropIndex({ rackId: 1, category: 1 });
    await db.collection('items').dropIndex({ createdBy: 1, createdAt: -1 });
    await db.collection('items').dropIndex({ quantity: 1, category: 1 });
    await db.collection('auditlogs').dropIndex({ userId: 1, timestamp: -1 });
    await db.collection('auditlogs').dropIndex({ entityType: 1, action: 1, timestamp: -1 });
    
    console.log('✓ Performance optimization indexes dropped');
  }
);

migrationManager.register(
  '1.2.0',
  'Add data validation constraints',
  async () => {
    const db = mongoose.connection.db;
    
    // Add validation rules to collections
    await db.command({
      collMod: 'items',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['itemId', 'name', 'quantity'],
          properties: {
            itemId: { bsonType: 'string', minLength: 1 },
            name: { bsonType: 'string', minLength: 1 },
            quantity: { bsonType: 'number', minimum: 0 },
            category: { bsonType: 'string' }
          }
        }
      },
      validationLevel: 'strict',
      validationAction: 'error'
    });
    
    await db.command({
      collMod: 'racks',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['rackNumber'],
          properties: {
            rackNumber: { bsonType: 'string', minLength: 1 },
            capacity: { bsonType: 'number', minimum: 0 },
            currentLoad: { bsonType: 'number', minimum: 0 }
          }
        }
      },
      validationLevel: 'strict',
      validationAction: 'error'
    });
    
    console.log('✓ Data validation constraints added');
  },
  async () => {
    const db = mongoose.connection.db;
    
    // Remove validation rules
    await db.command({
      collMod: 'items',
      validator: {},
      validationLevel: 'off'
    });
    
    await db.command({
      collMod: 'racks',
      validator: {},
      validationLevel: 'off'
    });
    
    console.log('✓ Data validation constraints removed');
  }
);

/**
 * Run migrations from command line
 */
async function runMigrations() {
  try {
    const config = getConfig();
    await mongoose.connect(config.database.uri);
    
    console.log('Connected to database for migrations');
    
    const results = await migrationManager.migrate();
    
    console.log('\nMigration Summary:');
    results.forEach(result => {
      const status = result.status === 'success' ? '✓' : '✗';
      console.log(`${status} ${result.version}: ${result.description} (${result.duration || 0}ms)`);
    });
    
    await mongoose.disconnect();
    console.log('\nMigrations completed successfully');
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  }
}

/**
 * Show migration status
 */
async function showStatus() {
  try {
    const config = getConfig();
    await mongoose.connect(config.database.uri);
    
    const status = await migrationManager.getStatus();
    
    console.log('\nMigration Status:');
    console.log(`Total migrations: ${status.totalMigrations}`);
    console.log(`Applied: ${status.appliedCount}`);
    console.log(`Pending: ${status.pendingCount}`);
    
    if (status.applied.length > 0) {
      console.log('\nApplied migrations:');
      status.applied.forEach(m => {
        console.log(`  ✓ ${m.version}: ${m.description} (${new Date(m.appliedAt).toISOString()})`);
      });
    }
    
    if (status.pending.length > 0) {
      console.log('\nPending migrations:');
      status.pending.forEach(m => {
        console.log(`  ○ ${m.version}: ${m.description}`);
      });
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Failed to get migration status:', error.message);
    process.exit(1);
  }
}

// Command line interface
if (require.main === module) {
  const command = process.argv[2];
  
  switch (command) {
    case 'migrate':
      runMigrations();
      break;
    case 'status':
      showStatus();
      break;
    case 'rollback':
      const targetVersion = process.argv[3];
      if (!targetVersion) {
        console.error('Please specify target version for rollback');
        process.exit(1);
      }
      // Rollback implementation would go here
      console.log(`Rollback to ${targetVersion} not implemented in this example`);
      break;
    default:
      console.log('Usage: node migrations.js [migrate|status|rollback <version>]');
      process.exit(1);
  }
}

module.exports = {
  MigrationManager,
  migrationManager,
  runMigrations,
  showStatus
};