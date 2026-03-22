/**
 * Demo script for Data Processor functionality
 * This script demonstrates the import/export capabilities of the inventory system
 */

const fs = require('fs');
const path = require('path');

// Sample CSV data for demonstration
const sampleCSVData = `name,description,quantity,category,rack_number
Laptop Computer,Dell Latitude 5520,15,Electronics,RACK-001
Office Chair,Ergonomic office chair,25,Furniture,RACK-002
Wireless Mouse,Logitech MX Master 3,50,Electronics,RACK-001
Desk Lamp,LED desk lamp with USB charging,30,Furniture,RACK-002
USB Cable,USB-C to USB-A cable 6ft,100,Electronics,RACK-003`;

// Sample JSON data for demonstration
const sampleJSONData = [
  {
    name: "Mechanical Keyboard",
    description: "Cherry MX Blue switches",
    quantity: 20,
    category: "Electronics",
    weight: 1.2,
    length: 45,
    width: 15,
    height: 3.5,
    value: 150.00
  },
  {
    name: "Monitor Stand",
    description: "Adjustable dual monitor stand",
    quantity: 12,
    category: "Furniture",
    weight: 2.5,
    length: 60,
    width: 25,
    height: 40,
    value: 89.99
  }
];

// Create demo files
function createDemoFiles() {
  console.log('Creating demo import files...');
  
  // Create uploads directory if it doesn't exist
  if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads', { recursive: true });
  }
  
  // Create sample CSV file
  fs.writeFileSync('uploads/sample-import.csv', sampleCSVData);
  console.log('✓ Created sample-import.csv');
  
  // Create sample JSON file
  fs.writeFileSync('uploads/sample-import.json', JSON.stringify(sampleJSONData, null, 2));
  console.log('✓ Created sample-import.json');
  
  console.log('\nDemo files created successfully!');
  console.log('\nTo test the data processor:');
  console.log('1. Start the server: npm start');
  console.log('2. Login to get an auth token');
  console.log('3. Use the following API endpoints:');
  console.log('');
  console.log('Import CSV:');
  console.log('POST /api/data/import/csv');
  console.log('- Upload the sample-import.csv file');
  console.log('');
  console.log('Import JSON:');
  console.log('POST /api/data/import/json');
  console.log('- Upload the sample-import.json file');
  console.log('');
  console.log('Export CSV:');
  console.log('GET /api/data/export/csv');
  console.log('- Optional query parameters: category, rackNumber, minQuantity, maxQuantity');
  console.log('');
  console.log('Export JSON:');
  console.log('GET /api/data/export/json');
  console.log('- Optional query parameters: category, rackNumber, minQuantity, maxQuantity');
  console.log('');
  console.log('Get Export Statistics:');
  console.log('GET /api/data/export/statistics');
  console.log('- Optional query parameters for filtering');
  console.log('');
  console.log('Download Files:');
  console.log('GET /api/data/download/{fileName}');
  console.log('- Download exported files');
  console.log('');
  console.log('Progress Tracking:');
  console.log('GET /api/data/progress/{operationId}');
  console.log('- Track import/export operation progress');
}

// Display feature summary
function displayFeatureSummary() {
  console.log('\n=== DATA PROCESSOR FEATURES ===\n');
  
  console.log('📥 IMPORT FUNCTIONALITY:');
  console.log('  • CSV file import with field mapping');
  console.log('  • JSON file import (array or single object)');
  console.log('  • Data validation and error reporting');
  console.log('  • Duplicate prevention');
  console.log('  • Rack assignment during import');
  console.log('  • Import summary with success/failure counts');
  console.log('');
  
  console.log('📤 EXPORT FUNCTIONALITY:');
  console.log('  • CSV export with proper escaping');
  console.log('  • JSON export with structured format');
  console.log('  • Selective export with filtering criteria');
  console.log('  • Data integrity validation');
  console.log('  • File generation and download');
  console.log('  • Export statistics and metadata');
  console.log('');
  
  console.log('🔧 API ENDPOINTS:');
  console.log('  • POST /api/data/import/csv - Import CSV files');
  console.log('  • POST /api/data/import/json - Import JSON files');
  console.log('  • GET /api/data/export/csv - Export to CSV');
  console.log('  • GET /api/data/export/json - Export to JSON');
  console.log('  • GET /api/data/download/{fileName} - Download files');
  console.log('  • GET /api/data/progress/{operationId} - Track progress');
  console.log('  • GET /api/data/export/statistics - Get export stats');
  console.log('');
  
  console.log('🛡️ SECURITY & VALIDATION:');
  console.log('  • Authentication required for all endpoints');
  console.log('  • File type validation (CSV/JSON only)');
  console.log('  • File size limits (10MB max)');
  console.log('  • Path traversal protection');
  console.log('  • Input sanitization and validation');
  console.log('  • Error handling and logging');
  console.log('');
  
  console.log('⚡ PERFORMANCE FEATURES:');
  console.log('  • Progress tracking for large operations');
  console.log('  • Memory-efficient streaming for CSV parsing');
  console.log('  • Automatic file cleanup after download');
  console.log('  • Bulk operations with transaction support');
  console.log('  • Optimized database queries with population');
  console.log('');
  
  console.log('📊 SUPPORTED FIELDS:');
  console.log('  • Core: itemId, name, description, quantity, category');
  console.log('  • Rack: rackNumber, rackId (automatic lookup)');
  console.log('  • Metadata: weight, dimensions (L/W/H), value');
  console.log('  • System: createdBy, createdAt, updatedAt');
  console.log('  • Field mapping for common variations');
}

// Main execution
if (require.main === module) {
  displayFeatureSummary();
  createDemoFiles();
}

module.exports = {
  createDemoFiles,
  displayFeatureSummary,
  sampleCSVData,
  sampleJSONData
};