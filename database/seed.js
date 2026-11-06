/**
 * Smile Care Database Seeder
 * Seeds development demo accounts and fictional clinical records.
 * Disabled in production environments.
 */
const { getDatabase, initSchema, hashPassword } = require('./db');

function seedDatabase() {
  console.log('[SEED] Initializing schema...');
  initSchema();
  const db = getDatabase();

  console.log('[SEED] Checking existing demo users...');
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@smilecare.com');
  if (existingUser) {
    console.log('[SEED] Demo data already exists. Skipping duplicate seeding.');
    return;
  }

  console.log('[SEED] Creating development demo accounts...');

  // 1. Administrator Account
  // Username: admin@smilecare.com | Temp Password: AdminDemo123!
  const adminPassHash = hashPassword('AdminDemo123!');
  const adminInsert = db.prepare(`
    INSERT INTO users (username, email, password_hash, role, is_active)
    VALUES (?, ?, ?, 'admin', 1)
  `).run('admin@smilecare.com', 'admin@smilecare.com', adminPassHash);
  const adminUserId = adminInsert.lastInsertRowid;

  // 2. Doctor Demo Account
  // Username: doctor@smilecare.com | Temp Password: DoctorDemo123!
  const doctorPassHash = hashPassword('DoctorDemo123!');
  const doctorUserInsert = db.prepare(`
    INSERT INTO users (username, email, password_hash, role, is_active)
    VALUES (?, ?, ?, 'doctor', 1)
  `).run('doctor@smilecare.com', 'doctor@smilecare.com', doctorPassHash);
  const doctorUserId = doctorUserInsert.lastInsertRowid;

  const doctorProfile = db.prepare(`
    INSERT INTO doctors (user_id, doctor_code, full_name, specialty, qualification, phone, email, room_number, bio, avatar_url)
    VALUES (?, 'DOC-101', 'Dr. Sarah Jenkins', 'Cosmetic Dentistry & Orthodontics', 'BDS, FCPS (Orthodontics)', '+92 301 5550192', 'doctor@smilecare.com', 'Dental Suite 1', 'Specialist in smile design, aligners, and aesthetic restorations with over 10 years of clinical practice.', '/images/dr-sarah.svg')
  `).run(doctorUserId);
  const doctorId = doctorProfile.lastInsertRowid;

  // Additional Fictional Doctor for Roster Display
  const doc2PassHash = hashPassword('DoctorDemo123!');
  const doc2UserInsert = db.prepare(`
    INSERT INTO users (username, email, password_hash, role, is_active)
    VALUES (?, ?, ?, 'doctor', 1)
  `).run('dr.tariq@smilecare.com', 'dr.tariq@smilecare.com', doc2PassHash);
  const doc2UserId = doc2UserInsert.lastInsertRowid;

  const doc2Profile = db.prepare(`
    INSERT INTO doctors (user_id, doctor_code, full_name, specialty, qualification, phone, email, room_number, bio, avatar_url)
    VALUES (?, 'DOC-102', 'Dr. Tariq Mehmood', 'Oral & Maxillofacial Surgery', 'BDS, MDS, Implantologist', '+92 321 5550188', 'dr.tariq@smilecare.com', 'Surgery Suite B', 'Consultant oral surgeon specializing in dental implants, surgical extractions, and restorative jaw alignments.', '/images/dr-tariq.svg')
  `).run(doc2UserId);
  const doc2Id = doc2Profile.lastInsertRowid;

  // Seed Doctor Schedules (Monday to Friday, 9:00 AM - 5:00 PM)
  const insertSchedule = db.prepare(`
    INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes)
    VALUES (?, ?, '09:00', '17:00', 30)
  `);
  for (let day = 1; day <= 5; day++) {
    insertSchedule.run(doctorId, day);
    insertSchedule.run(doc2Id, day);
  }

  // 3. Patient Demo Account
  // Username: patient@smilecare.com | Patient ID: PT-1001 | Temp Password: PatientDemo123!
  const patientPassHash = hashPassword('PatientDemo123!');
  const patientUserInsert = db.prepare(`
    INSERT INTO users (username, email, patient_id, password_hash, role, is_active)
    VALUES (?, ?, 'PT-1001', ?, 'patient', 1)
  `).run('patient@smilecare.com', 'patient@smilecare.com', patientPassHash);
  const patientUserId = patientUserInsert.lastInsertRowid;

  const patientProfile = db.prepare(`
    INSERT INTO patients (user_id, patient_id, full_name, dob, gender, phone, email, blood_group, emergency_contact, medical_history)
    VALUES (?, 'PT-1001', 'John Doe', '1994-05-12', 'Male', '+92 300 9876543', 'patient@smilecare.com', 'O+', 'Jane Doe (+92 300 1122334)', 'Mild penicillin allergy. No chronic systemic conditions. Regular 6-month dental checkups.')
  `).run(patientUserId);
  const patientId = patientProfile.lastInsertRowid;

  // Additional Sample Patient for Admin Directory
  const p2UserInsert = db.prepare(`
    INSERT INTO users (username, email, patient_id, password_hash, role, is_active)
    VALUES (?, ?, 'PT-1002', ?, 'patient', 1)
  `).run('ayesha.rehman@gmail.com', 'ayesha.rehman@gmail.com', hashPassword('PatientDemo123!'));
  db.prepare(`
    INSERT INTO patients (user_id, patient_id, full_name, dob, gender, phone, email, blood_group, emergency_contact, medical_history)
    VALUES (?, 'PT-1002', 'Ayesha Rehman', '1998-11-20', 'Female', '+92 333 4455667', 'ayesha.rehman@gmail.com', 'B+', 'Fatima Rehman (+92 333 9988776)', 'Orthodontic retainer wearer. Clean medical history.')
  `).run(p2UserInsert.lastInsertRowid);

  // 4. Sample Fictional Clinical Records for Demo Patient (John Doe)
  
  // Past Completed Appointment
  const apt1 = db.prepare(`
    INSERT INTO appointments (appointment_number, patient_id, doctor_id, appointment_date, start_time, end_time, status, treatment_type, reason)
    VALUES ('APT-2026-001', ?, ?, '2026-10-15', '10:00', '10:30', 'Completed', 'Dental Restoration', 'Sensitivity in upper right molar')
  `).run(patientId, doctorId);
  const apt1Id = apt1.lastInsertRowid;

  // Upcoming Scheduled Appointment
  db.prepare(`
    INSERT INTO appointments (appointment_number, patient_id, doctor_id, appointment_date, start_time, end_time, status, treatment_type, reason)
    VALUES ('APT-2026-002', ?, ?, '2026-11-10', '11:00', '11:30', 'Scheduled', 'Routine Scaling & Polish', '6-month preventive hygiene visit')
  `).run(patientId, doctorId);

  // Clinical Notes for Past Visit
  db.prepare(`
    INSERT INTO clinical_notes (appointment_id, patient_id, doctor_id, chief_complaint, clinical_examination, diagnosis, treatment_notes)
    VALUES (?, ?, ?, 'Cold sensitivity on tooth #14 during mastication', 'Defective margin on existing restoration. Secondary occlusal caries detected.', 'Dental Caries - Class II (Tooth #14)', 'Administered infiltration anesthesia. Caries excavated. Cavity restored with composite resin shade A2. Occlusion adjusted and polished.')
  `).run(apt1Id, patientId, doctorId);

  // Dental Record / Chart Entry
  db.prepare(`
    INSERT INTO dental_records (patient_id, doctor_id, appointment_id, tooth_number, surface, condition, procedure_done, notes, record_date)
    VALUES (?, ?, ?, '14', 'MOD', 'Caries Restored', 'Composite Resin Restoration', 'Excellent margin adaptation. Patient tolerated procedure well.', '2026-10-15')
  `).run(patientId, doctorId, apt1Id);

  // Prescription for Past Visit
  const rx1 = db.prepare(`
    INSERT INTO prescriptions (appointment_id, patient_id, doctor_id, prescription_date, instructions)
    VALUES (?, ?, ?, '2026-10-15', 'Take medications post-meals. Rinse with warm salt water after 24 hours. Avoid hard foods on right side for 48 hours.')
  `).run(apt1Id, patientId, doctorId);
  const rx1Id = rx1.lastInsertRowid;

  const insertRxItem = db.prepare(`
    INSERT INTO prescription_items (prescription_id, medicine_name, dosage, frequency, duration, instructions)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertRxItem.run(rx1Id, 'Ibuprofen', '400mg', 'TDS (Three times a day)', '3 days', 'Take with food for pain relief if needed');
  insertRxItem.run(rx1Id, 'Chlorhexidine Mouthwash 0.2%', '10ml', 'BD (Twice a day)', '5 days', 'Swish for 60 seconds after brushing');

  // Sample Invoice in PKR
  const inv1 = db.prepare(`
    INSERT INTO invoices (invoice_number, patient_id, appointment_id, subtotal, discount, total_amount, paid_amount, balance_due, currency, status, issue_date, due_date)
    VALUES ('INV-2026-001', ?, ?, 5000.0, 500.0, 4500.0, 4500.0, 0.0, 'PKR', 'Paid', '2026-10-15', '2026-10-15')
  `).run(patientId, apt1Id);
  const inv1Id = inv1.lastInsertRowid;

  db.prepare(`
    INSERT INTO payments (invoice_id, patient_id, amount, payment_method, reference_number, notes)
    VALUES (?, ?, 4500.0, 'Card', 'TXN-SC-98214', 'Settled in full via POS terminal at reception')
  `).run(inv1Id, patientId);

  console.log('[SEED] Development demo data successfully generated!');
}

if (require.main === module) {
  seedDatabase();
}

module.exports = { seedDatabase };

