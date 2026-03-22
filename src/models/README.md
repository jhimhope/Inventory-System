# Data Models

This directory contains all Mongoose schemas and models for the Inventory System.

## Models Overview

### User Model (`User.js`)
Manages user authentication and authorization.

**Fields:**
- `username`: Unique identifier (3-50 chars, alphanumeric + underscore)
- `passwordHash`: Bcrypt hashed password (auto-hashed on save)
- `email`: Unique email address (validated format)
- `role`: User role (operator, manager, admin)
- `createdAt`: Account creation timestamp
- `lastLogin`: Last login timestamp
- `isActive`: Account status flag

**Features:**
- Password hashing with bcrypt (cost factor 12)
- Email format validation
- Username uniqueness enforcement
- Password comparison method
- Active user filtering

### Item Model (`Item.js`)
Represents inventory items in the warehouse.

**Fields:**
- `itemId`: Unique item identifier (auto-generated if not provided)
- `name`: Item name (2-100 chars)
- `description`: Optional description (max 500 chars)
- `quantity`: Non-negative integer quantity
- `category`: Item category (default: "General")
- `rackId`: Reference to assigned rack (optional)
- `createdBy`: Reference to creating user
- `metadata`: Additional item properties (weight, dimensions, value)

**Features:**
- Auto-generation of unique item IDs
- Text search indexing on name and description
- Rack assignment tracking
- Quantity validation (non-negative integers)
- Category-based organization

### Rack Model (`Rack.js`)
Manages physical storage locations.

**Fields:**
- `rackNumber`: Unique rack identifier
- `location`: Physical location description
- `capacity`: Maximum storage capacity
- `currentLoad`: Current items count
- `zone`: Warehouse zone designation
- `isActive`: Rack availability status

**Features:**
- Unique rack number enforcement
- Capacity management and validation
- Utilization percentage calculation
- Zone-based organization
- Load tracking and validation

### AuditLog Model (`AuditLog.js`)
Tracks all system operations for compliance and debugging.

**Fields:**
- `action`: Operation type (create, update, delete, login, logout, etc.)
- `entityType`: Type of entity affected (item, rack, user, etc.)
- `entityId`: ID of affected entity
- `userId`: User performing the action
- `timestamp`: Operation timestamp
- `changes`: Object containing change details
- `ipAddress`: Client IP address
- `userAgent`: Client user agent
- `success`: Operation success flag
- `errorMessage`: Error details if failed
- `duration`: Operation duration in milliseconds
- `metadata`: Additional context data

**Features:**
- Comprehensive operation logging
- User activity tracking
- Error logging and analysis
- Performance monitoring
- Automatic log retention (1 year TTL)

## Indexes

### Performance Indexes
- **User**: `username`, `email`, `isActive`
- **Item**: `itemId`, `rackId`, `category`, `createdBy`, compound `(itemId, rackId)`
- **Rack**: `rackNumber`, `zone`, `isActive`, `location`
- **AuditLog**: `timestamp`, `userId`, `action`, `entityType`, `ipAddress`, `success`

### Text Search
- **Item**: Full-text search on `name` and `description` fields

## Relationships

```
User (1) -----> (N) Item [createdBy]
Rack (1) -----> (N) Item [rackId]
User (1) -----> (N) AuditLog [userId]
```

## Validation Rules

### User Validation
- Username: 3-50 characters, alphanumeric + underscore only
- Email: Valid email format, unique
- Password: Minimum 6 characters (hashed automatically)
- Role: Must be operator, manager, or admin

### Item Validation
- ItemId: Uppercase letters, numbers, hyphens, underscores only
- Name: 2-100 characters required
- Quantity: Non-negative integer required
- Description: Maximum 500 characters

### Rack Validation
- RackNumber: Uppercase letters, numbers, hyphens, underscores only, unique
- Capacity: Positive integer
- CurrentLoad: Cannot exceed capacity

### AuditLog Validation
- Action: Must be from predefined enum
- EntityType: Must be from predefined enum
- UserId: Required for all operations
- IpAddress: Valid IPv4/IPv6 format

## Usage Examples

### Creating Models
```javascript
const { User, Item, Rack, AuditLog } = require('./models');

// Create user
const user = new User({
  username: 'operator1',
  passwordHash: 'securepassword',
  email: 'operator@company.com',
  role: 'operator'
});

// Create item
const item = new Item({
  name: 'Laptop Computer',
  description: 'Dell Latitude 5520',
  quantity: 5,
  category: 'Electronics',
  createdBy: user._id
});

// Create rack
const rack = new Rack({
  rackNumber: 'A1-001',
  location: 'Warehouse A, Section 1',
  capacity: 50,
  zone: 'Electronics'
});
```

### Using Static Methods
```javascript
// Find items by rack
const rackItems = await Item.findByRack(rackId);

// Search items
const searchResults = await Item.searchItems('laptop', { category: 'Electronics' });

// Get user activity
const userActivity = await AuditLog.getUserActivity(userId, 100);

// Find available racks
const availableRacks = await Rack.findAvailable(10);
```

### Using Instance Methods
```javascript
// Compare password
const isValid = await user.comparePassword('password');

// Assign item to rack
await item.assignToRack(rackId);

// Add items to rack
await rack.addItems(5);

// Log action
await AuditLog.logAction({
  action: 'create',
  entityType: 'item',
  entityId: item._id,
  userId: user._id,
  changes: { name: item.name }
});
```