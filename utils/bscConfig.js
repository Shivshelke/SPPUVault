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
          'sem-1': { label: 'Sem 1', semValue: '1' },
          'sem-2': { label: 'Sem 2', semValue: '2' }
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
      'Software Engineering': 'SY B.Sc. CS VSC paper covering SDLC models, Agile, SRS documentation, UML diagrams, and software testing basics (35M Paper).',
      'Introduction to Artificial Intelligence': 'SY B.Sc. CS Open Elective introducing AI fundamentals, problem-solving agents, heuristic search, knowledge representation, and reasoning (35M Paper).',
      'Introduction to Cyber Security': 'SY B.Sc. CS Open Elective covering CIA triad, cyber threats, malware, network security basics, cryptography, and cyber laws (35M Paper).',
      'E-Commerce I': 'SY B.Sc. CS Open Elective covering e-commerce business models, digital payment gateways, online security, and e-marketing fundamentals (35M Paper).',
      'Web Design I': 'SY B.Sc. CS Open Elective covering HTML5 semantic tags, CSS3 styling, responsive layouts, forms, and basic client-side web design (35M Paper).',
      'Digital Marketing I': 'SY B.Sc. CS Open Elective covering SEO fundamentals, social media marketing, content strategy, email campaigns, and web analytics (35M Paper).',
      'AI for Everyone I': 'SY B.Sc. CS Open Elective introducing machine learning concepts, real-world AI applications, ethics, and responsible AI workflows (35M Paper).',
      'Indian Knowledge System in Computing': 'SY B.Sc. CS IKS paper exploring traditional Indian mathematical, algorithmic, linguistic, and logical traditions in computing (35M Paper).',
      'Embedded System With AVR Microcontroller': 'SY B.Sc. CS Electronics Minor covering AVR architecture, registers, GPIO programming, timers, interrupts, and interfacing (35M Paper).',
      'Mathematics for Computer Science I': 'SY B.Sc. CS Mathematics Minor covering discrete structures, relations, functions, recurrence relations, and algebraic systems (35M Paper).',
      'Syllabus': 'Official SPPU B.Sc. Computer Science (2024 NEP Pattern) syllabus PDFs for FY and SY including course structure, credits, and unit-wise topics.',
      'Professional Communication Skills II': 'FY B.Sc. CS Sem 2 AEC paper focusing on workplace communication, technical reports, group discussions, and interview skills (30M Paper).',
      'Advanced C Programming': 'FY B.Sc. CS Sem 2 Major covering structures, unions, dynamic memory allocation, file handling, command-line arguments, and bitwise operations (30M Paper).',
      'Principles of Digital Electronics': 'FY B.Sc. CS Sem 2 Electronics Minor covering number systems, logic gates, Boolean algebra, K-maps, combinational and sequential circuits (30M Paper).',
      'Graph Theory': 'FY B.Sc. CS Sem 2 Mathematics Minor covering graphs, paths, cycles, trees, Eulerian and Hamiltonian graphs, and planar graphs (30M Paper).',
      'Environment Education II': 'FY B.Sc. CS Sem 2 VEC paper covering environmental conservation, sustainable development, climate change, and biodiversity protection (30M Paper).'
    }
  },
  {
    slug: 'information-technology',
    name: 'B.Sc Information Technology',
    shortName: 'B.Sc IT',
    status: 'draft',
    yearKey: 'bsc_it',
    guides: [],
    guidesVerified: false,
    years: {
      fy: {
        label: 'FY B.Sc. IT',
        branch: 'FY B.Sc. IT',
        marksNote: 'FY 2024 Pattern (30M University Paper)',
        semesters: {
          'sem-1': { label: 'Sem 1', semValue: '1' }
        }
      },
      sy: {
        label: 'SY B.Sc. IT',
        branch: 'SY B.Sc. IT',
        marksNote: 'SY 2024 Pattern (35M University Paper)',
        semesters: {
          'sem-3': { label: 'Sem 3', semValue: '3' }
        }
      }
    },
    subjectDescriptions: {
      'Environmental Science': 'FY B.Sc. IT VEC paper covering ecosystems, biodiversity, pollution control, and environmental legislation (30M Paper).',
      'Professional Communication Skills': 'FY B.Sc. IT AEC paper focusing on technical writing, business communication, grammar, and presentation skills (30M Paper).',
      'Problem Solving Using Python Programming': 'FY B.Sc. IT Major covering Python syntax, control flow, functions, strings, lists, tuples, dictionaries, and file handling (30M Paper).',
      'Basics of Computer Network': 'FY B.Sc. IT Major covering OSI/TCP-IP models, transmission media, switching, IP addressing, and network devices (30M Paper).',
      'Fundamentals of Cloud Computing': 'FY B.Sc. IT Major introducing cloud service models (IaaS, PaaS, SaaS), deployment models, virtualization, and cloud security (30M Paper).',
      'Database Management System': 'FY B.Sc. IT SEC paper covering ER modeling, relational database design, SQL DDL/DML queries, and normalization (30M Paper).',
      'E-Commerce I': 'SY B.Sc. IT Open Elective covering e-commerce business models, digital payment gateways, online security, and e-marketing fundamentals (35M Paper).',
      'Web Design I': 'SY B.Sc. IT Open Elective covering HTML5 semantic tags, CSS3 styling, responsive layouts, forms, and basic client-side web design (35M Paper).',
      'Digital Marketing I': 'SY B.Sc. IT Open Elective covering SEO fundamentals, social media marketing, content strategy, email campaigns, and web analytics (35M Paper).',
      'AI for Everyone I': 'SY B.Sc. IT Open Elective introducing machine learning concepts, real-world AI applications, ethics, and responsible AI workflows (35M Paper).'
    }
  },
  {
    slug: 'data-science',
    name: 'B.Sc Data Science',
    shortName: 'B.Sc DS',
    status: 'draft',
    yearKey: 'bsc_ds',
    guides: [],
    guidesVerified: false,
    years: {
      fy: {
        label: 'FY B.Sc. DS',
        branch: 'FY B.Sc. DS',
        marksNote: 'FY 2024 Pattern (30M University Paper)',
        semesters: {
          'sem-1': { label: 'Sem 1', semValue: '1' }
        }
      },
      sy: {
        label: 'SY B.Sc. DS',
        branch: 'SY B.Sc. DS',
        marksNote: 'SY 2024 Pattern (35M University Paper)',
        semesters: {
          'sem-3': { label: 'Sem 3', semValue: '3' }
        }
      }
    },
    subjectDescriptions: {
      'Environmental Science': 'FY B.Sc. DS VEC paper covering ecosystems, biodiversity, pollution control, and environmental legislation (30M Paper).',
      'Professional Communication Skills': 'FY B.Sc. DS AEC paper focusing on technical writing, business communication, grammar, and presentation skills (30M Paper).',
      'Problem Solving and Python Programming': 'FY B.Sc. DS Major covering problem-solving logic, Python syntax, control structures, functions, data structures, and file handling (30M Paper).',
      'Descriptive Statistics': 'FY B.Sc. DS Major covering data collection, frequency distributions, measures of central tendency, dispersion, skewness, and correlation (30M Paper).',
      'Computational Mathematics': 'FY B.Sc. DS Major covering matrices, linear algebra, calculus fundamentals, numerical methods, and discrete math for data science (30M Paper).',
      'Computer Organization': 'FY B.Sc. DS SEC paper covering digital logic, CPU architecture, instruction cycles, memory hierarchy, and I/O organization (30M Paper).',
      'E-Commerce I': 'SY B.Sc. DS Open Elective covering e-commerce business models, digital payment gateways, online security, and e-marketing fundamentals (35M Paper).',
      'Web Design I': 'SY B.Sc. DS Open Elective covering HTML5 semantic tags, CSS3 styling, responsive layouts, forms, and basic client-side web design (35M Paper).',
      'Digital Marketing I': 'SY B.Sc. DS Open Elective covering SEO fundamentals, social media marketing, content strategy, email campaigns, and web analytics (35M Paper).',
      'AI for Everyone I': 'SY B.Sc. DS Open Elective introducing machine learning concepts, real-world AI applications, ethics, and responsible AI workflows (35M Paper).'
    }
  },
  {
    slug: 'cyber-and-digital-science',
    name: 'B.Sc Cyber and Digital Science',
    shortName: 'B.Sc Cyber',
    status: 'draft',
    yearKey: 'bsc_cyber',
    guides: [],
    guidesVerified: false,
    years: {
      fy: {
        label: 'FY B.Sc. Cyber',
        branch: 'FY B.Sc. Cyber',
        marksNote: 'FY 2024 Pattern (30M University Paper)',
        semesters: {
          'sem-1': { label: 'Sem 1', semValue: '1' }
        }
      },
      sy: {
        label: 'SY B.Sc. Cyber',
        branch: 'SY B.Sc. Cyber',
        marksNote: 'SY 2024 Pattern (35M University Paper)',
        semesters: {
          'sem-3': { label: 'Sem 3', semValue: '3' }
        }
      }
    },
    subjectDescriptions: {
      'Fundamentals of Linux Administration': 'FY B.Sc. Cyber Major covering Linux architecture, shell commands, file permissions, user management, and process control (30M Paper).',
      'Foundation of C Programming': 'FY B.Sc. Cyber Major covering algorithms, C syntax, loops, functions, arrays, pointers, and basic file handling (30M Paper).',
      'Information Technology': 'FY B.Sc. Cyber Major covering computer hardware, operating systems, networking basics, internet protocols, and IT applications (30M Paper).',
      'Environmental Science': 'FY B.Sc. Cyber VEC paper covering ecosystems, biodiversity, pollution control, and environmental legislation (30M Paper).',
      'Professional Communication Skills': 'FY B.Sc. Cyber AEC paper focusing on technical writing, business communication, grammar, and presentation skills (30M Paper).',
      'Linux System Administration': 'FY B.Sc. Cyber Major covering Linux filesystem hierarchy, disk partitioning, systemd services, networking, and shell scripting (30M Paper).',
      'Fundamentals of C Programming': 'FY B.Sc. Cyber Major covering problem solving, C programming constructs, arrays, strings, structures, and pointers (30M Paper).',
      'Fundamental of Computers': 'FY B.Sc. Cyber Major covering number systems, digital logic, computer memory, CPU architecture, and peripheral devices (30M Paper).',
      'Indian Knowledge System in Computing Policies': 'SY B.Sc. Cyber IKS paper exploring traditional Indian knowledge systems, ethics, and governance principles in computing (35M Paper).',
      'Web Technology': 'SY B.Sc. Cyber Minor covering HTML5, CSS3, JavaScript fundamentals, DOM manipulation, and client-server web architecture (35M Paper).',
      'Ethical Hacking I': 'SY B.Sc. Cyber Major covering reconnaissance, footprinting, scanning, enumeration, vulnerability assessment, and ethical hacking methodology (35M Paper).',
      'Cyber Ethics, Cyber Law and Cyber Policies': 'SY B.Sc. Cyber Major covering IT Act, cybercrime classifications, digital evidence, intellectual property, and cyber ethics (35M Paper).'
    }
  },
  {
    slug: 'aiml',
    name: 'B.Sc Artificial Intelligence and Machine Learning',
    shortName: 'B.Sc AI & ML',
    status: 'draft',
    yearKey: 'bsc_aiml',
    guides: [],
    guidesVerified: false,
    years: {
      fy: {
        label: 'FY B.Sc. AI & ML',
        branch: 'FY B.Sc. AI & ML',
        marksNote: 'FY 2024 Pattern (30M University Paper)',
        semesters: {
          'sem-1': { label: 'Sem 1', semValue: '1' }
        }
      }
    },
    subjectDescriptions: {
      'Environmental Science': 'FY B.Sc. AI & ML VEC paper covering ecosystems, biodiversity, pollution control, and environmental legislation (30M Paper).',
      'Professional Communication Skills': 'FY B.Sc. AI & ML AEC paper focusing on technical writing, business communication, grammar, and presentation skills (30M Paper).',
      'Object Oriented Concepts and Programming Using C++': 'FY B.Sc. AI & ML Major covering OOP principles, classes, objects, constructors, inheritance, polymorphism, and templates in C++ (30M Paper).',
      'Discrete Structures for Computer Science': 'FY B.Sc. AI & ML Minor covering propositional logic, sets, relations, functions, combinatorics, and graph theory basics (30M Paper).',
      'Notion of Statistical Data Analysis': 'FY B.Sc. AI & ML Minor covering statistical measures, data summarization, correlation, regression basics, and exploratory analysis (30M Paper).',
      'Basic Probability Theory and Discrete Distributions': 'FY B.Sc. AI & ML SEC paper covering probability axioms, Bayes theorem, random variables, Binomial, and Poisson distributions (30M Paper).'
    }
  },
  {
    slug: 'regular',
    name: 'B.Sc Regular',
    shortName: 'B.Sc Regular',
    status: 'draft',
    yearKey: 'bsc_regular',
    guides: [],
    guidesVerified: false,
    years: {
      fy: {
        label: 'FY B.Sc. Regular',
        branch: 'FY B.Sc. Regular',
        marksNote: 'FY 2024 Pattern (30M University Paper)',
        semesters: {
          'sem-1': { label: 'Sem 1', semValue: '1' }
        }
      },
      sy: {
        label: 'SY B.Sc. Regular',
        branch: 'SY B.Sc. Regular',
        marksNote: 'SY 2024 Pattern (35M University Paper)',
        semesters: {
          'sem-3': { label: 'Sem 3', semValue: '3' }
        }
      }
    },
    majors: [
      'Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics', 'Statistics',
      'Microbiology', 'Biotechnology', 'Geography', 'Psychology', 'Electronic Science', 'Geology',
      'Environmental Science', 'Nanoscience and Nanotechnology', 'Seed Technology', 'Wine Technology',
      'Defence and Strategic Studies', 'Open Electives (Shared)'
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
