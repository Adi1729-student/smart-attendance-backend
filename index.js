require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const { v4: uuidv4 } = require('uuid');
const { verifySignatureBase64 } = require('./utils');
const userRoutes = require('./users');       // ✅ Existing Users route
const studentRoutes = require('./students'); // ✅ Import students.js

const app = express();
app.use(cors());
app.use(express.json());

// Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// -------------------- ROOT TEST ROUTE --------------------
app.get('/', (req, res) => res.json({ ok: true }));

// -------------------- STUDENTS ROUTES --------------------
app.use('/students', studentRoutes); // ✅ Mount students.js here

// -------------------- USERS ROUTES --------------------
app.use('/users', userRoutes);

// -------------------- DEVICE ROUTES --------------------
app.post('/devices/bind', async (req, res) => {
  const { user_id, pubkey } = req.body;
  if (!user_id || !pubkey)
    return res.status(400).json({ error: 'missing fields' });

  const device_id = uuidv4();

  try {
    const { data, error } = await supabase
      .from('devices')
      .insert([{ user_id, device_id, pubkey }])
      .select();

    if (error) throw error;

    res.json({ ok: true, device: data[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || err });
  }
});

// -------------------- FACE ENROLLMENT --------------------
app.post('/enroll', async (req, res) => {
  const { user_id, embedding } = req.body;
  if (!user_id || !Array.isArray(embedding))
    return res.status(400).json({ error: 'invalid payload' });

  const { data, error } = await supabase
    .from('face_embeddings')
    .insert([{ user_id, vector: embedding }])
    .select();
  if (error) return res.status(500).json({ error });
  res.json({ ok: true, embedding_id: data[0].id });
});

// -------------------- SESSION START --------------------
app.post('/session/start', async (req, res) => {
  const { teacher_id, batch_id, room_id } = req.body;
  if (!teacher_id)
    return res.status(400).json({ error: 'teacher_id required' });

  const session_uuid = uuidv4();
  const session_code = Math.random().toString(36).slice(2, 8).toUpperCase();
  const { data, error } = await supabase
    .from('sessions')
    .insert([
      {
        teacher_id,
        session_uuid,
        session_code,
        batch_id,
        room_id,
        start_time: new Date().toISOString(),
      },
    ])
    .select();
  if (error) return res.status(500).json({ error });
  res.json({ ok: true, session: data[0] });
});

// -------------------- ATTENDANCE SYNC --------------------
app.post('/sync/attendance', async (req, res) => {
  const { session_id, teacher_id, records } = req.body;
  if (!session_id || !Array.isArray(records))
    return res.status(400).json({ error: 'invalid payload' });

  const { data, error } = await supabase
    .from('attendance')
    .insert(records)
    .select();
  if (error) return res.status(500).json({ error });
  res.json({ ok: true, count: data.length });
});

// -------------------- GET DEVICE BY ID --------------------
app.get('/devices/by-device/:device_id', async (req, res) => {
  const { device_id } = req.params;
  if (!device_id) return res.status(400).json({ error: 'device_id required' });

  try {
    const { data, error } = await supabase
      .from('devices')
      .select('id, device_id, pubkey, user_id, users(id, username, name, email, user_type)')
      .eq('device_id', device_id)
      .limit(1);

    if (error) throw error;
    if (!data || data.length === 0) return res.status(404).json({ error: 'not found' });

    return res.json({ device: data[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || err });
  }
});

// -------------------- ATTENDANCE MARK --------------------
app.post("/attendance/mark", async (req, res) => {
  const { student_id, device_id } = req.body;

  if (!student_id || !device_id)
    return res.status(400).json({ error: "student_id and device_id are required" });

  try {
    // Step 1: Check student exists
    const { data: studentRows, error: studentErr } = await supabase
      .from("students")
      .select("id")
      .eq("id", student_id)
      .limit(1);

    if (studentErr) throw studentErr;
    if (!studentRows || studentRows.length === 0)
      return res.status(404).json({ error: "Student not found" });

    // Step 2: Find the device
    const { data: deviceRows, error: deviceErr } = await supabase
      .from("devices")
      .select("id, user_id, device_id")
      .eq("device_id", device_id)
      .limit(1);

    if (deviceErr) throw deviceErr;
    if (!deviceRows || deviceRows.length === 0)
      return res.status(404).json({ error: "Device not found" });

    const device = deviceRows[0];

    // Step 3: Get or create an active session
    const { data: sessionRows, error: sessionErr } = await supabase
      .from("sessions")
      .select("id")
      .eq("teacher_id", device.user_id)
      .is("end_time", null)
      .limit(1);

    if (sessionErr) throw sessionErr;

    let session_id;
    if (sessionRows && sessionRows.length > 0) {
      session_id = sessionRows[0].id;
    } else {
      const { data: newSession, error: newSessionErr } = await supabase
        .from("sessions")
        .insert([
          {
            teacher_id: device.user_id,
            session_uuid: uuidv4(),
            session_code: Math.random().toString(36).slice(2, 8).toUpperCase(),
            start_time: new Date().toISOString(),
          },
        ])
        .select();

      if (newSessionErr) throw newSessionErr;
      session_id = newSession[0].id;
    }

    // ✅ Step 4: Insert attendance using student_id
    const { error: insertErr } = await supabase
      .from("attendance")
      .insert([
        {
          student_id, 
          device_id: device.id,
          session_id,
          timestamp: new Date().toISOString(),
          status: "present",
        },
      ]);

    if (insertErr) throw insertErr;

    res.json({ success: true, message: "Attendance marked", session_id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error", details: err.message || err });
  }
});

// -------------------- START SERVER --------------------
app.listen(process.env.PORT || 3000, () =>
  console.log('Server running on', process.env.PORT || 3000)
);
