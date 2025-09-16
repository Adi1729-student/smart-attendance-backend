const express = require('express');
const router = express.Router();
const { createClient } = require('@supabase/supabase-js');

// Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// ✅ Add a new student
router.post('/', async (req, res) => {
  try {
    const { name, roll_no } = req.body;

    if (!name || !roll_no) {
      return res.status(400).json({ error: 'name and roll_no are required' });
    }

    const { data, error } = await supabase
      .from('students')
      .insert([{ name, roll_no }])
      .select();

    if (error) throw error;

    res.json({ success: true, student: data[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error', details: err.message });
  }
});

// ✅ Get all students
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.from('students').select('*');
    if (error) throw error;

    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error', details: err.message });
  }
});

module.exports = router;
// ----------------------------------------------------