/**
 * utils/bscConfig.js — Config-driven Course & B.Sc. Program Layer
 * Programs activate one at a time behind per-program Launch Gates:
 *   >= 20 verified 2024-pattern PYQ PDFs + >= 2 study guides + filled per-subject descriptions
 */

const BSC_NOTICE = 'SPPU Non-Autonomous Pattern — autonomous college papers may differ.';
const COMING_SOON_TELEGRAM = 'https://t.me/sppupyqs';

const HOMEPAGE_COURSES = [
  { slug: 'engineering', name: 'Engineering', status: 'live', badge: 'LIVE · Most Popular', subtitle: 'FE, SE, TE & BE Question Papers (2024 Pattern)' },
  { slug: 'bsc', name: 'B.Sc', status: 'live', badge: 'LIVE', subtitle: 'B.Sc Computer Science & Allied Programs (2024 Pattern)' },
  { slug: 'bca', name: 'BCA', status: 'coming_soon', badge: 'Coming Soon' },
  { slug: 'bcom', name: 'B.Com', status: 'coming_soon', badge: 'Coming Soon' },
  { slug: 'bba', name: 'BBA', status: 'coming_soon', badge: 'Coming Soon' },
  { slug: 'mba', name: 'MBA', status: 'coming_soon', badge: 'Coming Soon' },
  { slug: 'bpharm', name: 'B.Pharm', status: 'coming_soon', badge: 'Coming Soon' }
];

const BSC_PROGRAMS = [
  {
    slug: 'computer-science',
    name: 'B.Sc Computer Science',
    shortName: 'B.Sc CS',
    status: 'draft', // Ships in draft until Launch Gate passes & Admin sets Active
    yearKey: 'bsc_cs',
    guides: [
      '/guides/sppu-bsc-cs-2024-pattern-guide',
      '/guides/sppu-bsc-cs-fy-sy-exam-marks-guide'
    ],
    guidesVerified: false, // Pending final review before activation
    years: {
      fy: {
        label: 'FY B.Sc. CS',
        branch: 'FY B.Sc. CS',
        marksNote: 'FY 2024 Pattern (30M University Paper)',
        semesters: {
          'sem-1': { label: 'Sem 1', semValue: '1' }
        }
      },
      sy: {
        label: 'SY B.Sc. CS',
        branch: 'SY B.Sc. CS',
        marksNote: 'SY 2024 Pattern (35M University Paper)',
        semesters: {
          'sem-3': { label: 'Sem 3', semValue: '3' }
        }
      }
    },
    subjectDescriptions: {
      'Problem Solving using Computer and C Programming': 'Core FY B.Sc. CS paper covering algorithms, flowcharts, C syntax, control structures, arrays, pointers, functions, and file handling (30M Paper).',
      'Matrix Algebra': 'FY B.Sc. CS Mathematics Minor covering matrices, determinants, rank, system of linear equations, eigenvalues, and Cayley-Hamilton theorem (30M Paper).',
      'Principles of Analog Electronics': 'FY B.Sc. CS Electronics Minor covering semiconductor diodes, rectifiers, BJT biasing, operational amplifiers, and oscillators (30M Paper).',
      'Environmental Science': 'Compulsory Value Education Course covering ecosystems, biodiversity, pollution control, and environmental legislation (30M Paper).',
      'Professional Communication Skills': 'Ability Enhancement Course focusing on technical writing, business communication, grammar, and presentation skills (30M Paper).',
      'Basics of Computer Hardware': 'Open Elective introducing CPU architecture, motherboards, memory types, storage devices, SMPS, and I/O peripherals (30M Paper).',
      'Office Automation I': 'Open Elective covering word processing, spreadsheet formulas, pivot tables, and presentation design (30M Paper).',
      'Introduction to Computers & Basics of Internet': 'Open Elective covering computer fundamentals, operating systems basics, web browsers, email, and cyber hygiene (30M Paper).',
      'Introduction to Google Apps I': 'Open Elective covering Google Docs, Sheets, Slides, Drive collaboration, and Google Forms (30M Paper).',
      'Fundamentals of Computers I': 'Open Elective covering number systems, hardware/software classification, memory hierarchy, and basic networking (30M Paper).',
      'Introduction to Data Science': 'Open Elective introducing data lifecycle, exploratory data analysis, data visualization, and basic statistical concepts (30M Paper).',
      'Data Structures and Algorithms - I': 'SY B.Sc. CS Major covering asymptotic analysis, searching, sorting, linked lists, stacks, and queues (35M Paper).',
      'Database Management System I': 'SY B.Sc. CS Major covering ER diagrams, relational algebra, normalization (1NF-BCNF), and SQL queries (35M Paper).',
      'Software Engineering': 'SY B.Sc. CS VSC paper covering SDLC models, Agile, SRS documentation, UML diagrams, and software testing basics (35M Paper).'
    }
  },
  {
    slug: 'information-technology',
    name: 'B.Sc Information Technology',
    shortName: 'B.Sc IT',
    status: 'coming_soon'
  },
  {
    slug: 'data-science',
    name: 'B.Sc Data Science',
    shortName: 'B.Sc DS',
    status: 'coming_soon'
  },
  {
    slug: 'cyber-and-digital-science',
    name: 'B.Sc Cyber and Digital Science',
    shortName: 'B.Sc Cyber',
    status: 'coming_soon'
  },
  {
    slug: 'aiml',
    name: 'B.Sc Artificial Intelligence and Machine Learning',
    shortName: 'B.Sc AI & ML',
    status: 'coming_soon'
  },
  {
    slug: 'regular',
    name: 'B.Sc Regular',
    shortName: 'B.Sc Regular',
    status: 'coming_soon',
    majors: [
      'Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics', 'Statistics',
      'Microbiology', 'Biotechnology', 'Geography', 'Psychology', 'Electronic Science', 'Geology'
    ]
  }
];

function getBscProgram(slug) {
  return BSC_PROGRAMS.find(p => p.slug === String(slug || '').toLowerCase()) || null;
}

function getPublicBscPrograms() {
  return BSC_PROGRAMS.filter(p => p.status === 'live' || p.status === 'draft');
}

function getLiveBscPrograms() {
  return BSC_PROGRAMS.filter(p => p.status === 'live');
}

function evaluateBscLaunchGate(program, files) {
  const list = Array.isArray(files) ? files : [];
  const paperCount = list.length;
  const guideCount = program.guidesVerified ? (program.guides || []).length : 0;
  const uniqueSubjects = Array.from(new Set(list.map(f => f.subject).filter(Boolean)));
  const descs = program.subjectDescriptions || {};
  const missingDescriptions = uniqueSubjects.filter(s => !descs[s] || !String(descs[s]).trim());

  const reasons = [];
  if (paperCount < 20) reasons.push(`Need >= 20 verified 2024 Pattern PYQs (currently ${paperCount})`);
  if (guideCount < 2) reasons.push(`Need >= 2 verified study guides (currently ${guideCount})`);
  if (missingDescriptions.length > 0) {
    reasons.push(`Missing per-subject descriptions for ${missingDescriptions.length} subject(s)`);
  }

  return {
    eligible: reasons.length === 0,
    paperCount,
    guideCount,
    totalSubjects: uniqueSubjects.length,
    missingDescriptions,
    reasons
  };
}

module.exports = {
  BSC_NOTICE,
  COMING_SOON_TELEGRAM,
  HOMEPAGE_COURSES,
  BSC_PROGRAMS,
  getBscProgram,
  getPublicBscPrograms,
  getLiveBscPrograms,
  evaluateBscLaunchGate
};
