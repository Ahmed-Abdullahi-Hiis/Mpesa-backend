require('dotenv').config();
const express = require('express');
const axios = require('axios');
const base64 = require('base-64');
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
app.use(bodyParser.json());
app.use(cors()); // Allow your Flutter app to access this backend

// Environment variables
const consumerKey = process.env.MPESA_CONSUMER_KEY;
const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
const shortcode = process.env.MPESA_SHORTCODE;
const passkey = process.env.MPESA_PASSKEY;
const callbackURL = process.env.MPESA_CALLBACK_URL;
const env = process.env.MPESA_ENV || 'sandbox'; // live or sandbox

// Safaricom URLs
const urls = {
  sandbox: {
    oauth: 'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials',
    stkPush: 'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest',
  },
  live: {
    oauth: 'https://api.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials',
    stkPush: 'https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest',
  },
};

// Generate OAuth token
async function getToken() {
  const auth = base64.encode(`${consumerKey}:${consumerSecret}`);
  const { data } = await axios.get(urls[env].oauth, {
    headers: { Authorization: `Basic ${auth}` },
  });
  return data.access_token;
}

// STK Push endpoint
app.post('/api/mpesa/stk-push', async (req, res) => {
  try {
    const { phone, amount, product_name } = req.body;

    if (!phone.startsWith('254')) {
      return res.status(400).json({ status: 'error', message: 'Phone number must start with 254' });
    }

    const token = await getToken();
    const timestamp = new Date().toISOString().replace(/[-:TZ.]/g, '').substring(0, 14);
    const password = base64.encode(shortcode + passkey + timestamp);

    const payload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: amount,
      PartyA: phone,
      PartyB: shortcode,
      PhoneNumber: phone,
      CallBackURL: callbackURL,
      AccountReference: product_name || 'Payment',
      TransactionDesc: `Payment for ${product_name || 'order'}`,
    };

    const { data } = await axios.post(urls[env].stkPush, payload, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });

    res.json({
      status: 'success',
      data: {
        CheckoutRequestID: data.CheckoutRequestID,
        ResponseCode: data.ResponseCode,
        ResponseDescription: data.ResponseDescription,
      },
    });
  } catch (error) {
    console.error(error.response?.data || error.message);
    res.status(500).json({ status: 'error', message: error.response?.data?.errorMessage || error.message });
  }
});

// Callback endpoint
app.post('/api/customer/callback', (req, res) => {
  console.log('STK Callback received:', JSON.stringify(req.body, null, 2));
  res.status(200).send('OK');
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`M-Pesa backend running on port ${PORT}`));
