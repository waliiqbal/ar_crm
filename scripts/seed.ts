/**
 * Seeds a fresh database: 4 campuses, 1 Super Admin, per campus 1 Campus Manager,
 * 1 Admin, 1 Accountant, 2 Instructors and 8 students, plus 3 courses.
 *
 *   npm run seed            (wipes the database first)
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import mongoose, { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { Campus } from "@/models/Campus";
import { User } from "@/models/User";
import { Settings } from "@/models/Settings";
import { Course } from "@/models/Course";
import { Student } from "@/models/Student";
import { Staff } from "@/models/Staff";
import { AuditLog } from "@/models/AuditLog";
import { nextSeq } from "@/models/Counter";
import type { Role } from "@/lib/roles";

const PKR = (rupees: number) => rupees * 100; // store as paisa

const STAFF_PASSWORD = "Staff@123";
const ADMIN_PASSWORD = "Admin@123";
const STUDENT_PASSWORD = "Student@123";

const CAMPUSES = [
  { name: "Karachi", city: "Karachi", code: "KHI", note: "Head office" },
  { name: "Faisalabad", city: "Faisalabad", code: "FSD", note: "" },
  { name: "Islamabad", city: "Islamabad", code: "ISB", note: "" },
  { name: "Lahore", city: "Lahore", code: "LHR", note: "Fourth campus — name to confirm" },
];

type StaffSeed = { name: string; roles: Role[]; key: string; designation: string; salary: number };

const STAFF: Record<string, StaffSeed[]> = {
  KHI: [
    { name: "Imran Qureshi", roles: ["campus_manager"], key: "manager", designation: "Campus Manager", salary: 120000 },
    { name: "Sana Baig", roles: ["admin"], key: "admin", designation: "Receptionist", salary: 45000 },
    { name: "Farhan Siddiqui", roles: ["accountant"], key: "accounts", designation: "Accountant", salary: 60000 },
    { name: "Engr. Tariq Mehmood", roles: ["instructor"], key: "instructor1", designation: "Senior Instructor", salary: 85000 },
    { name: "Nadia Hussain", roles: ["instructor"], key: "instructor2", designation: "Teacher", salary: 60000 },
  ],
  FSD: [
    { name: "Kashif Javed", roles: ["campus_manager"], key: "manager", designation: "Campus Manager", salary: 100000 },
    { name: "Rabia Anwar", roles: ["admin"], key: "admin", designation: "Receptionist", salary: 40000 },
    { name: "Usman Ghani", roles: ["accountant"], key: "accounts", designation: "Accountant", salary: 55000 },
    { name: "Engr. Shahid Iqbal", roles: ["instructor"], key: "instructor1", designation: "Instructor", salary: 75000 },
    { name: "Mehwish Akram", roles: ["instructor"], key: "instructor2", designation: "Teacher", salary: 55000 },
  ],
  ISB: [
    { name: "Bilal Ahmed Khan", roles: ["campus_manager"], key: "manager", designation: "Campus Manager", salary: 110000 },
    { name: "Hira Shah", roles: ["admin"], key: "admin", designation: "Receptionist", salary: 45000 },
    { name: "Waqas Abbasi", roles: ["accountant"], key: "accounts", designation: "Accountant", salary: 60000 },
    { name: "Engr. Naveed Akhtar", roles: ["instructor"], key: "instructor1", designation: "Instructor", salary: 80000 },
    { name: "Saima Rauf", roles: ["instructor"], key: "instructor2", designation: "Teacher", salary: 58000 },
  ],
  LHR: [
    { name: "Asad Mahmood", roles: ["campus_manager"], key: "manager", designation: "Campus Manager", salary: 110000 },
    { name: "Zainab Tariq", roles: ["admin"], key: "admin", designation: "Receptionist", salary: 42000 },
    { name: "Hamza Rafiq", roles: ["accountant"], key: "accounts", designation: "Accountant", salary: 58000 },
    { name: "Engr. Adnan Butt", roles: ["instructor"], key: "instructor1", designation: "Instructor", salary: 78000 },
    { name: "Amna Yousaf", roles: ["instructor"], key: "instructor2", designation: "Teacher", salary: 56000 },
  ],
};

const STUDENTS: Record<string, [string, string][]> = {
  KHI: [
    ["Muhammad Ali Raza", "Raza Hussain"],
    ["Ahmed Faraz", "Faraz Ahmed Sheikh"],
    ["Hassan Jamil", "Jamil Akhtar"],
    ["Ayesha Noor", "Noor Muhammad"],
    ["Syed Zain Abbas", "Syed Abbas Naqvi"],
    ["Daniyal Khan", "Rashid Khan"],
    ["Fatima Zahra", "Zahid Hussain"],
    ["Umer Farooq", "Farooq Ahmed"],
  ],
  FSD: [
    ["Ali Hamza", "Muhammad Aslam"],
    ["Hamid Nawaz", "Nawaz Sharif Gill"],
    ["Saad Rehman", "Abdul Rehman"],
    ["Iqra Batool", "Ghulam Abbas"],
    ["Talha Mushtaq", "Mushtaq Ali"],
    ["Waleed Asghar", "Asghar Ali Cheema"],
    ["Maham Shahzad", "Shahzad Iqbal"],
    ["Rizwan Haider", "Haider Ali"],
  ],
  ISB: [
    ["Abdullah Qazi", "Qazi Imtiaz"],
    ["Hamza Awan", "Khalid Awan"],
    ["Shayan Malik", "Tahir Malik"],
    ["Aiman Fatima", "Mubashir Hassan"],
    ["Noman Satti", "Javed Satti"],
    ["Fahad Kayani", "Liaquat Kayani"],
    ["Mahnoor Raja", "Raja Saleem"],
    ["Haris Durrani", "Kamran Durrani"],
  ],
  LHR: [
    ["Usama Bajwa", "Pervaiz Bajwa"],
    ["Moiz Chaudhry", "Chaudhry Arshad"],
    ["Shahzaib Ali", "Liaqat Ali"],
    ["Komal Arif", "Arif Mehmood"],
    ["Ahsan Iqbal Dar", "Iqbal Dar"],
    ["Junaid Saleem", "Saleem Akhtar"],
    ["Sidra Naseem", "Naseem Ahmed"],
    ["Taimoor Sabir", "Sabir Hussain"],
  ],
};

const COURSES = [
  {
    name: "Diploma in Aircraft Maintenance Engineering (Mechanical)",
    durationMonths: 24,
    admissionFee: PKR(25000),
    monthlyFee: PKR(18000),
    yearlyFee: PKR(200000),
  },
  {
    name: "Diploma in Avionics",
    durationMonths: 24,
    admissionFee: PKR(25000),
    monthlyFee: PKR(20000),
    yearlyFee: PKR(220000),
  },
  {
    name: "Aircraft Maintenance Technician (Short Course)",
    durationMonths: 6,
    admissionFee: PKR(10000),
    monthlyFee: PKR(15000),
    yearlyFee: null,
  },
];

const ADDRESSES: Record<string, string[]> = {
  KHI: ["Gulshan-e-Iqbal Block 13-D", "North Nazimabad Block H", "DHA Phase 6", "Malir Cantt"],
  FSD: ["Peoples Colony No. 1", "Madina Town", "Jinnah Colony", "Satiana Road"],
  ISB: ["G-11/3", "F-10 Markaz", "I-8/4", "Bahria Town Phase 4"],
  LHR: ["Johar Town Block J", "Model Town Extension", "Allama Iqbal Town", "Cantt, Saddar"],
};

const QUALS = ["Matric (Science)", "FSc Pre-Engineering", "ICS", "DAE Mechanical", "FSc Pre-Medical"];
const SOURCES = ["walk_in", "phone", "facebook", "data_list", "referral"] as const;

function phone(seed: number) {
  const prefixes = ["0300", "0301", "0312", "0321", "0333", "0345"];
  return `${prefixes[seed % prefixes.length]}${String(1000000 + ((seed * 7919) % 8999999)).padStart(7, "0")}`;
}

function cnic(seed: number) {
  const n = String(1000000000000 + ((seed * 104729) % 8999999999999));
  return `${n.slice(0, 5)}-${n.slice(5, 12)}-${n.slice(12)}`;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI missing — copy .env.example to .env.local");
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
    throw new Error("Refusing to wipe a production database. Pass --force if you really mean it.");
  }

  await mongoose.connect(uri);
  console.log("Connected. Clearing database…");
  await mongoose.connection.db!.dropDatabase();
  await Promise.all([Campus, User, Settings, Course, Student, Staff, AuditLog].map((m) => m.syncIndexes()));

  await Settings.create({ key: "global", instituteName: "AR Aerospace" });

  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const staffHash = await bcrypt.hash(STAFF_PASSWORD, 10);
  const studentHash = await bcrypt.hash(STUDENT_PASSWORD, 10);

  const superAdmin = await User.create({
    name: "Abdul Rauf Khan",
    email: "director@araerospace.pk",
    phone: "03001234567",
    passwordHash: adminHash,
    roles: ["super_admin"],
    campusId: null,
  });
  const by = superAdmin._id;

  const courses = await Course.insertMany(COURSES.map((c) => ({ ...c, createdBy: by })));

  const logins: { campus: string; role: string; name: string; login: string; password: string }[] = [
    { campus: "All", role: "Super Admin", name: superAdmin.name, login: superAdmin.email, password: ADMIN_PASSWORD },
  ];

  let seed = 1;
  const year2 = String(new Date().getFullYear()).slice(-2);

  for (const c of CAMPUSES) {
    const campus = await Campus.create({ ...c, createdBy: by });
    const code = c.code.toLowerCase();

    // Staff
    let staffCard = 1;
    for (const s of STAFF[c.code]) {
      const user = await User.create({
        name: s.name,
        email: `${s.key}.${code}@araerospace.pk`,
        phone: phone(seed++),
        passwordHash: staffHash,
        roles: s.roles,
        campusId: campus._id,
        createdBy: by,
      });
      await Staff.create({
        campusId: campus._id,
        createdBy: by,
        userId: user._id,
        designation: s.designation,
        monthlySalary: PKR(s.salary),
        requiredHours: 180,
        cardNo: `${c.code}-S${String(staffCard++).padStart(2, "0")}`,
      });
      logins.push({
        campus: c.name,
        role: s.roles.map((r) => r.replace("_", " ")).join(" + "),
        name: s.name,
        login: user.email,
        password: STAFF_PASSWORD,
      });
    }

    // Students
    for (const [i, [name, guardian]] of STUDENTS[c.code].entries()) {
      const seq = await nextSeq(`${c.code}-roll-${year2}`);
      const rollNo = `${c.code}-${year2}-${String(seq).padStart(3, "0")}`;
      const course = courses[i % 3 === 2 ? 2 : i % 2];
      const yearly = i === 3 && course.yearlyFee != null;
      const student = await Student.create({
        campusId: campus._id,
        createdBy: by,
        rollNo,
        name,
        guardianName: guardian,
        cnic: cnic(seed),
        dob: new Date(2003 + (i % 5), (i * 3) % 12, 5 + i),
        phone: phone(seed++),
        parentWhatsapp: phone(seed++),
        address: `${ADDRESSES[c.code][i % 4]}, ${c.city}`,
        qualification: QUALS[i % QUALS.length],
        leadSource: SOURCES[i % SOURCES.length],
        courseId: course._id,
        batch: course.durationMonths === 6 ? `Short-${year2}-A` : `Batch ${year2}-A`,
        cardNo: `${c.code}-${1001 + i}`,
        feePlan: yearly ? "yearly" : "monthly",
        discountPct: i === 1 ? 5 : 0,
        discountReason: i === 1 ? "Sibling already enrolled" : "",
        discountStatus: i === 1 ? "applied" : "none",
        status: "active",
        admissionDate: new Date(new Date().getFullYear(), 0, 10 + i),
      });
      const user = await User.create({
        name,
        email: `${rollNo.toLowerCase()}@students.araerospace.pk`,
        passwordHash: studentHash,
        roles: ["student"],
        campusId: campus._id,
        studentId: student._id,
        createdBy: by,
      });
      if (i === 0) {
        logins.push({ campus: c.name, role: "student", name, login: `${rollNo} (or ${user.email})`, password: STUDENT_PASSWORD });
      }
    }
  }

  await AuditLog.create({
    userId: by as Types.ObjectId,
    userName: "System",
    role: "system",
    action: "seed",
    summary: "Database filled with sample data",
  });

  console.log("\nSeed complete.\n");
  console.table(logins);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
