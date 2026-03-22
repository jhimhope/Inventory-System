const mongoose = require('mongoose');

const rackSchema = new mongoose.Schema({
  rackNumber: {
    type: String,
    required: [true, 'Rack number is required'],
    unique: true,
    trim: true,
    uppercase: true,
    match: [/^[A-Z0-9-_]+$/, 'Rack number can only contain uppercase letters, numbers, hyphens, and underscores']
  },
  location: {
    type: String,
    trim: true,
    maxlength: [100, 'Location cannot exceed 100 characters'],
    default: ''
  },
  capacity: {
    type: Number,
    min: [1, 'Capacity must be at least 1'],
    validate: {
      validator: Number.isInteger,
      message: 'Capacity must be a whole number'
    },
    default: 100
  },
  currentLoad: {
    type: Number,
    min: [0, 'Current load cannot be negative'],
    validate: {
      validator: Number.isInteger,
      message: 'Current load must be a whole number'
    },
    default: 0
  },
  zone: {
    type: String,
    trim: true,
    maxlength: [50, 'Zone cannot exceed 50 characters'],
    default: 'General'
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true,
  toJSON: {
    transform: function(doc, ret) {
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance and uniqueness
rackSchema.index({ rackNumber: 1 });
rackSchema.index({ zone: 1 });
rackSchema.index({ isActive: 1 });
rackSchema.index({ location: 1 });

// Virtual for calculating utilization percentage
rackSchema.virtual('utilizationPercentage').get(function() {
  if (this.capacity === 0) return 0;
  return Math.round((this.currentLoad / this.capacity) * 100);
});

// Virtual for available capacity
rackSchema.virtual('availableCapacity').get(function() {
  return Math.max(0, this.capacity - this.currentLoad);
});

// Virtual for checking if rack is full
rackSchema.virtual('isFull').get(function() {
  return this.currentLoad >= this.capacity;
});

// Pre-save validation to ensure currentLoad doesn't exceed capacity
rackSchema.pre('save', function(next) {
  if (this.currentLoad > this.capacity) {
    const error = new Error('Current load cannot exceed rack capacity');
    error.name = 'ValidationError';
    return next(error);
  }
  next();
});

// Static method to find active racks
rackSchema.statics.findActive = function() {
  return this.find({ isActive: true });
};

// Static method to find racks by zone
rackSchema.statics.findByZone = function(zone) {
  return this.find({ zone, isActive: true });
};

// Static method to find available racks (not full)
rackSchema.statics.findAvailable = function(minCapacity = 1) {
  return this.find({
    isActive: true,
    $expr: {
      $gte: [{ $subtract: ['$capacity', '$currentLoad'] }, minCapacity]
    }
  });
};

// Static method to find racks by utilization
rackSchema.statics.findByUtilization = function(minPercent = 0, maxPercent = 100) {
  return this.aggregate([
    {
      $match: { isActive: true }
    },
    {
      $addFields: {
        utilizationPercentage: {
          $multiply: [
            { $divide: ['$currentLoad', '$capacity'] },
            100
          ]
        }
      }
    },
    {
      $match: {
        utilizationPercentage: {
          $gte: minPercent,
          $lte: maxPercent
        }
      }
    }
  ]);
};

// Instance method to check if rack can accommodate items
rackSchema.methods.canAccommodate = function(quantity) {
  return this.isActive && (this.currentLoad + quantity <= this.capacity);
};

// Instance method to add items to rack
rackSchema.methods.addItems = async function(quantity) {
  if (!this.canAccommodate(quantity)) {
    throw new Error(`Cannot add ${quantity} items. Available capacity: ${this.availableCapacity}`);
  }
  
  this.currentLoad += quantity;
  return this.save();
};

// Instance method to remove items from rack
rackSchema.methods.removeItems = async function(quantity) {
  if (quantity > this.currentLoad) {
    throw new Error(`Cannot remove ${quantity} items. Current load: ${this.currentLoad}`);
  }
  
  this.currentLoad = Math.max(0, this.currentLoad - quantity);
  return this.save();
};

// Instance method to get rack contents (items)
rackSchema.methods.getContents = async function() {
  const Item = mongoose.model('Item');
  return Item.find({ rackId: this._id }).populate('createdBy');
};

// Instance method to calculate total items count
rackSchema.methods.getTotalItemsCount = async function() {
  const Item = mongoose.model('Item');
  const items = await Item.find({ rackId: this._id });
  return items.reduce((total, item) => total + item.quantity, 0);
};

// Instance method to update current load based on actual items
rackSchema.methods.syncCurrentLoad = async function() {
  const actualLoad = await this.getTotalItemsCount();
  this.currentLoad = actualLoad;
  return this.save();
};

module.exports = mongoose.model('Rack', rackSchema);