/**
 * Comprehensive validation schemas for all API endpoints
 * Provides standardized validation rules for the inventory system
 */

/**
 * Common validation patterns
 */
const patterns = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  objectId: /^[0-9a-fA-F]{24}$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  alphanumeric: /^[a-zA-Z0-9]+$/,
  alphanumericWithSpaces: /^[a-zA-Z0-9\s]+$/,
  rackNumber: /^[A-Z0-9]{1,10}$/,
  itemId: /^[A-Z0-9\-_]{1,50}$/
};

/**
 * Authentication validation schemas
 */
const authSchemas = {
  login: {
    body: {
      identifier: {
        required: true,
        type: 'string',
        minLength: 3,
        maxLength: 100
      },
      password: {
        required: true,
        type: 'string',
        minLength: 6,
        maxLength: 128
      }
    }
  },

  register: {
    body: {
      username: {
        required: true,
        type: 'string',
        minLength: 3,
        maxLength: 50,
        pattern: patterns.alphanumeric
      },
      email: {
        required: true,
        type: 'email',
        maxLength: 100
      },
      password: {
        required: true,
        type: 'string',
        minLength: 8,
        maxLength: 128,
        validate: (value) => {
          // Password must contain at least one uppercase, lowercase, number, and special character
          const hasUpper = /[A-Z]/.test(value);
          const hasLower = /[a-z]/.test(value);
          const hasNumber = /\d/.test(value);
          const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(value);
          
          if (!hasUpper) return 'Password must contain at least one uppercase letter';
          if (!hasLower) return 'Password must contain at least one lowercase letter';
          if (!hasNumber) return 'Password must contain at least one number';
          if (!hasSpecial) return 'Password must contain at least one special character';
          
          return true;
        }
      },
      role: {
        required: false,
        type: 'string',
        enum: ['operator', 'manager', 'admin']
      }
    }
  },

  refresh: {
    body: {
      refreshToken: {
        required: false,
        type: 'string'
      }
    }
  }
};

/**
 * Item validation schemas
 */
const itemSchemas = {
  create: {
    body: {
      name: {
        required: true,
        type: 'string',
        minLength: 1,
        maxLength: 200
      },
      description: {
        required: false,
        type: 'string',
        maxLength: 1000
      },
      quantity: {
        required: true,
        type: 'number',
        integer: true,
        min: 0
      },
      category: {
        required: false,
        type: 'string',
        maxLength: 100
      },
      rackId: {
        required: false,
        type: 'objectId'
      },
      metadata: {
        required: false,
        type: 'object',
        validate: (value) => {
          if (value.weight !== undefined && (typeof value.weight !== 'number' || value.weight < 0)) {
            return 'Weight must be a positive number';
          }
          if (value.value !== undefined && (typeof value.value !== 'number' || value.value < 0)) {
            return 'Value must be a positive number';
          }
          if (value.dimensions && typeof value.dimensions === 'object') {
            const { length, width, height } = value.dimensions;
            if (length !== undefined && (typeof length !== 'number' || length <= 0)) {
              return 'Dimensions length must be a positive number';
            }
            if (width !== undefined && (typeof width !== 'number' || width <= 0)) {
              return 'Dimensions width must be a positive number';
            }
            if (height !== undefined && (typeof height !== 'number' || height <= 0)) {
              return 'Dimensions height must be a positive number';
            }
          }
          return true;
        }
      }
    }
  },

  update: {
    params: {
      id: {
        required: true,
        type: 'objectId'
      }
    },
    body: {
      name: {
        required: false,
        type: 'string',
        minLength: 1,
        maxLength: 200
      },
      description: {
        required: false,
        type: 'string',
        maxLength: 1000
      },
      quantity: {
        required: false,
        type: 'number',
        integer: true,
        min: 0
      },
      category: {
        required: false,
        type: 'string',
        maxLength: 100
      },
      metadata: {
        required: false,
        type: 'object'
      }
    }
  },

  search: {
    query: {
      searchTerm: {
        required: false,
        type: 'string',
        maxLength: 200
      },
      category: {
        required: false,
        type: 'string',
        maxLength: 100
      },
      rackId: {
        required: false,
        type: 'objectId'
      },
      minQuantity: {
        required: false,
        type: 'number',
        integer: true,
        min: 0
      },
      maxQuantity: {
        required: false,
        type: 'number',
        integer: true,
        min: 0
      },
      sortBy: {
        required: false,
        type: 'string',
        enum: ['name', 'quantity', 'category', 'createdAt', 'updatedAt']
      },
      sortOrder: {
        required: false,
        type: 'string',
        enum: ['asc', 'desc']
      },
      page: {
        required: false,
        type: 'number',
        integer: true,
        min: 1
      },
      limit: {
        required: false,
        type: 'number',
        integer: true,
        min: 1,
        max: 100
      }
    }
  },

  assignRack: {
    params: {
      id: {
        required: true,
        type: 'objectId'
      }
    },
    body: {
      rackId: {
        required: true,
        type: 'objectId'
      }
    }
  },

  updateQuantity: {
    params: {
      id: {
        required: true,
        type: 'objectId'
      }
    },
    body: {
      quantity: {
        required: true,
        type: 'number',
        integer: true,
        min: 0
      }
    }
  }
};

/**
 * Rack validation schemas
 */
const rackSchemas = {
  create: {
    body: {
      rackNumber: {
        required: true,
        type: 'string',
        pattern: patterns.rackNumber,
        maxLength: 10
      },
      location: {
        required: false,
        type: 'string',
        maxLength: 200
      },
      capacity: {
        required: false,
        type: 'number',
        integer: true,
        min: 1
      },
      zone: {
        required: false,
        type: 'string',
        maxLength: 50
      }
    }
  },

  update: {
    params: {
      id: {
        required: true,
        type: 'objectId'
      }
    },
    body: {
      location: {
        required: false,
        type: 'string',
        maxLength: 200
      },
      capacity: {
        required: false,
        type: 'number',
        integer: true,
        min: 1
      },
      zone: {
        required: false,
        type: 'string',
        maxLength: 50
      },
      isActive: {
        required: false,
        type: 'boolean'
      }
    }
  }
};

/**
 * Assignment validation schemas
 */
const assignmentSchemas = {
  create: {
    body: {
      itemId: {
        required: true,
        type: 'objectId'
      },
      rackId: {
        required: true,
        type: 'objectId'
      }
    }
  },

  move: {
    body: {
      itemId: {
        required: true,
        type: 'objectId'
      },
      fromRackId: {
        required: true,
        type: 'objectId'
      },
      toRackId: {
        required: true,
        type: 'objectId'
      }
    }
  }
};

/**
 * Report validation schemas
 */
const reportSchemas = {
  generate: {
    body: {
      type: {
        required: true,
        type: 'string',
        enum: ['inventory', 'rack', 'category', 'low-stock']
      },
      filters: {
        required: false,
        type: 'object',
        validate: (value) => {
          if (value.category && typeof value.category !== 'string') {
            return 'Category filter must be a string';
          }
          if (value.rackId && !patterns.objectId.test(value.rackId)) {
            return 'RackId filter must be a valid ObjectId';
          }
          if (value.minQuantity !== undefined && (typeof value.minQuantity !== 'number' || value.minQuantity < 0)) {
            return 'MinQuantity filter must be a non-negative number';
          }
          if (value.maxQuantity !== undefined && (typeof value.maxQuantity !== 'number' || value.maxQuantity < 0)) {
            return 'MaxQuantity filter must be a non-negative number';
          }
          return true;
        }
      },
      format: {
        required: false,
        type: 'string',
        enum: ['json', 'pdf', 'csv']
      }
    }
  }
};

/**
 * Data processor validation schemas
 */
const dataProcessorSchemas = {
  import: {
    body: {
      format: {
        required: true,
        type: 'string',
        enum: ['csv', 'json']
      },
      options: {
        required: false,
        type: 'object',
        validate: (value) => {
          if (value.skipDuplicates !== undefined && typeof value.skipDuplicates !== 'boolean') {
            return 'skipDuplicates must be a boolean';
          }
          if (value.updateExisting !== undefined && typeof value.updateExisting !== 'boolean') {
            return 'updateExisting must be a boolean';
          }
          return true;
        }
      }
    }
  },

  export: {
    body: {
      format: {
        required: true,
        type: 'string',
        enum: ['csv', 'json']
      },
      filters: {
        required: false,
        type: 'object'
      },
      fields: {
        required: false,
        type: 'array',
        validate: (value) => {
          const validFields = ['name', 'description', 'quantity', 'category', 'rackNumber', 'location', 'createdAt'];
          return value.every(field => validFields.includes(field)) || 
                 `Fields must be one of: ${validFields.join(', ')}`;
        }
      }
    }
  }
};

/**
 * Audit validation schemas
 */
const auditSchemas = {
  search: {
    query: {
      action: {
        required: false,
        type: 'string',
        enum: ['create', 'update', 'delete', 'login', 'logout']
      },
      entityType: {
        required: false,
        type: 'string',
        enum: ['item', 'rack', 'user']
      },
      userId: {
        required: false,
        type: 'objectId'
      },
      startDate: {
        required: false,
        type: 'string',
        validate: (value) => {
          const date = new Date(value);
          return !isNaN(date.getTime()) || 'Invalid date format';
        }
      },
      endDate: {
        required: false,
        type: 'string',
        validate: (value) => {
          const date = new Date(value);
          return !isNaN(date.getTime()) || 'Invalid date format';
        }
      },
      page: {
        required: false,
        type: 'number',
        integer: true,
        min: 1
      },
      limit: {
        required: false,
        type: 'number',
        integer: true,
        min: 1,
        max: 100
      }
    }
  }
};

module.exports = {
  patterns,
  authSchemas,
  itemSchemas,
  rackSchemas,
  assignmentSchemas,
  reportSchemas,
  dataProcessorSchemas,
  auditSchemas
};