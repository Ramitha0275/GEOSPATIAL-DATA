require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'))); // Serve frontend

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'your_secret_key';

const userSchema = new mongoose.Schema({
  email: String,
  paymentStatus: { type: String, enum: ['paid', 'unpaid'], default: 'unpaid' },
  requestHistory: [
    {
      requestId: String,
      timestamp: Date,
      endpoint: String,
      requestParams: mongoose.Schema.Types.Mixed,
      resultUrl: String
    }
  ]
});
const User = mongoose.model('User', userSchema);

const auth = async (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ status: 'error', message: 'No token provided' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);
    if (!user) throw new Error();

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ status: 'error', message: 'Invalid token' });
  }
};

app.post('/api/data/region', auth, async (req, res) => {
  const user = req.user;

  if (user.paymentStatus !== 'paid') {
    return res.status(402).json({ status: 'error', message: 'Access denied. Please complete payment to use this feature.' });
  }

  const { center, radius_km, dataType } = req.body;
  const requestId = uuidv4();
  const timestamp = new Date();
  const fileExt = dataType === 'potholes' ? 'geojson' : 'tif';
  const resultUrl = `https://storage.cloud.com/results/${user._id}/${requestId}.${fileExt}`;

  user.requestHistory.push({
    requestId,
    timestamp,
    endpoint: '/api/data/region',
    requestParams: { center, radius_km, dataType },
    resultUrl
  });

  await user.save();

  res.json({
    status: 'success',
    message: 'Your data is ready for download.',
    requestId,
    downloadUrl: resultUrl
  });
});

app.post('/api/data/path', auth, async (req, res) => {
  const user = req.user;

  if (user.paymentStatus !== 'paid') {
    return res.status(402).json({ status: 'error', message: 'Access denied. Please complete payment to use this feature.' });
  }

  const { start_coords, end_coords, buffer_meters, dataType } = req.body;
  const requestId = uuidv4();
  const timestamp = new Date();
  const fileExt = dataType === 'potholes' ? 'geojson' : 'tif';
  const resultUrl = `https://storage.cloud.com/results/${user._id}/${requestId}.${fileExt}`;

  user.requestHistory.push({
    requestId,
    timestamp,
    endpoint: '/api/data/path',
    requestParams: { start_coords, end_coords, buffer_meters, dataType },
    resultUrl
  });

  await user.save();

  res.json({
    status: 'success',
    message: 'Your data is ready for download.',
    requestId,
    downloadUrl: resultUrl
  });
});

app.get('/api/user/history', auth, async (req, res) => {
  const user = req.user;
  const history = user.requestHistory.map(({ requestId, timestamp, endpoint, requestParams }) => ({
    requestId, timestamp, endpoint, requestParams
  }));
  res.json({ history });
});

app.get('/api/user/history/:requestId', auth, async (req, res) => {
  const user = req.user;
  const entry = user.requestHistory.find(r => r.requestId === req.params.requestId);
  if (!entry) {
    return res.status(404).json({ status: 'error', message: 'Request ID not found' });
  }
  res.json({
    requestId: entry.requestId,
    downloadUrl: entry.resultUrl
  });
});

mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => {
  console.log('✅ MongoDB connected');
  app.listen(PORT, () => console.log(`🚀 Server running at http://localhost:${PORT}`));
})
.catch(err => console.error('❌ DB Error:', err));
