const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema({
  route: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  password: { type: String, default: '' }
});

module.exports = mongoose.model('Setting', settingSchema);
