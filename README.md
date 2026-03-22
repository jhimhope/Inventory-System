# Inventory Management System

A comprehensive warehouse management application built with Node.js, Express.js, and MongoDB for tracking and managing inventory items across multiple storage locations.

## Features

- **User Authentication**: Secure JWT-based authentication and session management
- **Item Management**: Complete CRUD operations for inventory items
- **Location Tracking**: Rack-based storage location management
- **Reporting**: Generate and print comprehensive inventory reports
- **Data Import/Export**: Bulk operations with CSV and JSON support
- **Audit Logging**: Complete operation tracking and error logging

## Technology Stack

- **Backend**: Node.js with Express.js framework
- **Database**: MongoDB with Mongoose ODM
- **Authentication**: JWT tokens with bcryptjs password hashing
- **File Processing**: Multer for uploads, CSV parser for imports
- **Reporting**: PDFKit for report generation
- **Testing**: Jest with fast-check for property-based testing

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Set up environment**:
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

3. **Start MongoDB** (ensure MongoDB is running locally or update MONGODB_URI)

4. **Run the application**:
   ```bash
   npm run dev  # Development mode with nodemon
   npm start    # Production mode
   ```

5. **Run tests**:
   ```bash
   npm test              # Run all tests
   npm run test:watch    # Watch mode
   npm run test:coverage # With coverage report
   ```

## API Endpoints

- `GET /health` - Health check
- `GET /api` - API information
- `POST /api/auth/login` - User authentication
- `GET /api/items` - List inventory items
- `POST /api/items` - Create new item
- `GET /api/racks` - List storage racks
- `POST /api/reports` - Generate reports
- `POST /api/import` - Import data
- `GET /api/export` - Export data

## Project Structure

```
├── src/                 # Source code
├── tests/              # Test files
├── config/             # Configuration files
├── uploads/            # File uploads
├── reports/            # Generated reports
├── package.json        # Dependencies and scripts
└── README.md          # This file
```

## Development

The system follows a modular architecture with clear separation of concerns:

- **Authentication Module**: User login and session management
- **Item Manager**: Inventory item lifecycle management
- **Location Manager**: Storage rack and assignment management
- **Report Generator**: Report creation and formatting
- **Data Processor**: Import/export functionality

## Testing Strategy

The project uses a dual testing approach:

- **Unit Tests**: Specific examples and edge cases
- **Property-Based Tests**: Universal properties using fast-check

All tests validate against the requirements and design specifications.

## License

MIT License