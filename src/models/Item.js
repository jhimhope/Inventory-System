const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  itemId: {
    type: String,
    unique: true,
    trim: true,
    uppercase: true,
    match: [/^[A-Z0-9-_]+$/, 'Item ID can only contain uppercase letters, numbers, hyphens, and underscores']
  },
  name: {
    type: String,
    required: [true, 'Item name is required'],
    trim: true,
    minlength: [2, 'Item name must be at least 2 characters long'],
    maxlength: [100, 'Item name cannot exceed 100 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Description cannot exceed 500 characters'],
    default: ''
  },
  quantity: {
    type: Number,
    required: [true, 'Quantity is required'],
    min: [0, 'Quantity cannot be negative'],
    validate: {
      validator: Number.isInteger,
      message: 'Quantity must be a whole number'
    }
  },
  category: {
    type: String,
    trim: true,
    maxlength: [50, 'Category cannot exceed 50 characters'],
    default: 'General'
  },
  rackId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Rack',
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Created by user is required']
  },
  metadata: {
    weight: {
      type: Number,
      min: [0, 'Weight cannot be negative'],
      default: null
    },
    dimensions: {
      length: {
        type: Number,
        min: [0, 'Length cannot be negative'],
        default: null
      },
      width: {
        type: Number,
        min: [0, 'Width cannot be negative'],
        default: null
      },
      height: {
        type: Number,
        min: [0, 'Height cannot be negative'],
        default: null
      }
    },
    value: {
      type: Number,
      min: [0, 'Value cannot be negative'],
      default: null
    }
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

// Compound indexes for performance
itemSchema.index({ itemId: 1 });
itemSchema.index({ rackId: 1 });
itemSchema.index({ category: 1 });
itemSchema.index({ createdBy: 1 });
itemSchema.index({ itemId: 1, rackId: 1 });
itemSchema.index({ name: 'text', description: 'text' }); // Text search index

// Virtual for calculating volume
itemSchema.virtual('volume').get(function() {
  const { length, width, height } = this.metadata.dimensions;
  if (length && width && height) {
    return length * width * height;
  }
  return null;
});

// Pre-save middleware to generate itemId if not provided
itemSchema.pre('save', async function(next) {
  if (!this.itemId) {
    // Generate a unique item ID
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substr(2, 4).toUpperCase();
    this.itemId = `ITEM-${timestamp}-${random}`;
  }
  next();
});

// Static method to find items by rack
itemSchema.statics.findByRack = function(rackId) {
  return this.find({ rackId }).populate('rackId createdBy');
};

// Static method to search items
itemSchema.statics.searchItems = function(searchTerm, filters = {}) {
  const query = { ...filters };
  
  if (searchTerm) {
    query.$or = [
      { itemId: { $regex: searchTerm, $options: 'i' } },
      { name: { $regex: searchTerm, $options: 'i' } },
      { description: { $regex: searchTerm, $options: 'i' } },
      { category: { $regex: searchTerm, $options: 'i' } }
    ];
  }
  
  return this.find(query).populate('rackId createdBy');
};

// Static method to get items by category
itemSchema.statics.findByCategory = function(category) {
  return this.find({ category }).populate('rackId createdBy');
};

// Static method to get low stock items
itemSchema.statics.findLowStock = function(threshold = 10) {
  return this.find({ quantity: { $lte: threshold } }).populate('rackId createdBy');
};

// Instance method to assign to rack
itemSchema.methods.assignToRack = async function(rackId) {
  this.rackId = rackId;
  return this.save();
};

// Instance method to remove from rack
itemSchema.methods.removeFromRack = async function() {
  this.rackId = null;
  return this.save();
};

// Instance method to update quantity
itemSchema.methods.updateQuantity = async function(newQuantity) {
  if (newQuantity < 0) {
    throw new Error('Quantity cannot be negative');
  }
  this.quantity = newQuantity;
  return this.save();
};

module.exports = mongoose.model('Item', itemSchema);