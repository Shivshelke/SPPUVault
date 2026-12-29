// SPPU Grade Points Mapping
const GRADE_POINTS = {
  'O': 10,
  'A+': 9,
  'A': 8,
  'B+': 7,
  'B': 6,
  'C': 5,
  'P': 4,
  'F': 0
};

let selectedPattern = '2024';

// Sample default semester: 5 subjects
const DEFAULT_PRESET = [
  { name: 'Engineering Mathematics – I', credits: 4, grade: 'A+' },
  { name: 'Engineering Physics', credits: 4, grade: 'A' },
  { name: 'Basic Electrical Engineering', credits: 3, grade: 'O' },
  { name: 'Engineering Mechanics', credits: 3, grade: 'B+' },
  { name: 'Programming & Problem Solving', credits: 3, grade: 'A' }
];

function toggleMobileMenu() {
  const navLinks = document.getElementById('navLinks');
  const hamburger = document.getElementById('hamburger');
  if (navLinks) navLinks.classList.toggle('mobile-open');
  if (hamburger) hamburger.classList.toggle('active');
}

function switchPattern(pattern) {
  selectedPattern = pattern;
  document.getElementById('pat2024Btn').classList.toggle('active', pattern === '2024');
  document.getElementById('pat2019Btn').classList.toggle('active', pattern === '2019');
  document.getElementById('resPatternBadge').textContent = pattern + ' Pattern';
  calculateSGPA();
}

function gradeFromMarks(marks) {
  const m = parseFloat(marks);
  if (isNaN(m) || m < 0) return 'F';
  if (m >= 90) return 'O';
  if (m >= 80) return 'A+';
  if (m >= 70) return 'A';
  if (m >= 60) return 'B+';
  if (m >= 50) return 'B';
  if (m >= 45) return 'C';
  if (m >= 40) return 'P';
  return 'F';
}

function addSubjectRow(sub = { name: '', credits: 3, grade: 'A' }) {
  const container = document.getElementById('subjectRowsList');
  const rowId = 'sub_' + Math.random().toString(36).substring(2, 9);

  const row = document.createElement('div');
  row.className = 'subject-row';
  row.id = rowId;

  row.innerHTML = `
    <div class="subject-row-name-col">
      <label class="subject-field-label">Subject Name</label>
      <input type="text" class="calc-input sub-name" placeholder="e.g. Subject Name" value="${escapeHtml(sub.name)}" oninput="calculateSGPA()" />
    </div>
    <div>
      <label class="subject-field-label">Credits</label>
      <input type="number" class="calc-input sub-credits" min="1" max="10" step="1" value="${sub.credits || 3}" oninput="calculateSGPA()" />
    </div>
    <div>
      <label class="subject-field-label">Marks (0–100)</label>
      <input type="number" class="calc-input sub-marks" min="0" max="100" placeholder="Optional" oninput="handleMarksInput(this, '${rowId}')" />
    </div>
    <div>
      <label class="subject-field-label">Grade</label>
      <select class="calc-select sub-grade" onchange="calculateSGPA()">
        <option value="O" ${sub.grade === 'O' ? 'selected' : ''}>O (10)</option>
        <option value="A+" ${sub.grade === 'A+' ? 'selected' : ''}>A+ (9)</option>
        <option value="A" ${sub.grade === 'A' ? 'selected' : ''}>A (8)</option>
        <option value="B+" ${sub.grade === 'B+' ? 'selected' : ''}>B+ (7)</option>
        <option value="B" ${sub.grade === 'B' ? 'selected' : ''}>B (6)</option>
        <option value="C" ${sub.grade === 'C' ? 'selected' : ''}>C (5)</option>
        <option value="P" ${sub.grade === 'P' ? 'selected' : ''}>P (4)</option>
        <option value="F" ${sub.grade === 'F' ? 'selected' : ''}>F (0)</option>
      </select>
    </div>
    <div class="subject-row-del-col">
      <button type="button" class="calc-row-del-btn" onclick="removeSubjectRow('${rowId}')" title="Remove Subject">&times;</button>
    </div>
  `;

  container.appendChild(row);
  calculateSGPA();
}

function handleMarksInput(inputEl, rowId) {
  const row = document.getElementById(rowId);
  if (!row) return;
  const marksVal = inputEl.value.trim();
  const gradeSelect = row.querySelector('.sub-grade');
  if (marksVal !== '' && inputEl.validity.valid) {
    const autoGrade = gradeFromMarks(marksVal);
    if (gradeSelect) gradeSelect.value = autoGrade;
  }
  calculateSGPA();
}

function removeSubjectRow(rowId) {
  const row = document.getElementById(rowId);
  const container = document.getElementById('subjectRowsList');
  if (row && container.children.length > 1) {
    row.remove();
    calculateSGPA();
  } else if (container.children.length <= 1) {
    alert('You must have at least one subject row.');
  }
}

function loadSamplePreset() {
  const container = document.getElementById('subjectRowsList');
  container.innerHTML = '';
  DEFAULT_PRESET.forEach(sub => addSubjectRow(sub));
  calculateSGPA();
}

function resetCalculator() {
  loadSamplePreset();
  const prevC = document.getElementById('prevCredits');
  const prevG = document.getElementById('prevCgpa');
  if (prevC) prevC.value = '';
  if (prevG) prevG.value = '';
  calculateSGPA();
}

function getAcademicClass(sgpa, hasFail) {
  if (hasFail || sgpa < 4.0) return { text: 'Fail / ATKT Backlog', color: '#ef4444' };
  if (sgpa >= 7.75) return { text: 'First Class with Distinction', color: '#10b981' };
  if (sgpa >= 6.75) return { text: 'First Class', color: '#3b82f6' };
  if (sgpa >= 6.25) return { text: 'Higher Second Class', color: '#6366f1' };
  if (sgpa >= 5.75) return { text: 'Second Class', color: '#f59e0b' };
  return { text: 'Pass Class', color: '#94a3b8' };
}

function calculateSGPA() {
  const rows = document.querySelectorAll('#subjectRowsList .subject-row');
  let totalCredits = 0;
  let totalGradePoints = 0;
  let hasFail = false;
  let hasValidationError = false;

  rows.forEach(row => {
    const nameInput = row.querySelector('.sub-name');
    const creditsInput = row.querySelector('.sub-credits');
    const marksInput = row.querySelector('.sub-marks');
    const gradeSelect = row.querySelector('.sub-grade');

    const credits = parseFloat(creditsInput.value) || 0;
    const grade = gradeSelect.value;
    const gp = GRADE_POINTS[grade] !== undefined ? GRADE_POINTS[grade] : 0;

    const isRowInvalid = !credits || !creditsInput.validity.valid || !marksInput.validity.valid;
    hasValidationError ||= isRowInvalid;
    row.classList.toggle('has-error', isRowInvalid);

    if (grade === 'F') hasFail = true;

    totalCredits += credits;
    totalGradePoints += (credits * gp);
  });

  const previous = document.getElementById('prevCredits');
  const average = document.getElementById('prevCgpa');
  const historyEntered = previous.value !== '' || average.value !== '';
  const invalidHistory = !previous.validity.valid || !average.validity.valid ||
    (historyEntered && (!(previous.valueAsNumber > 0) || average.value === ''));
  document.getElementById('calcError').textContent = hasValidationError
    ? 'Check each subject. Enter 1–10 whole credits and marks between 0 and 100.'
    : invalidHistory ? 'Enter positive previous credits and a CGPA from 0 to 10, or clear both fields.' : '';
  if (hasValidationError) {
    for (const id of ['resSgpa', 'resPercent', 'resTotalCredits', 'resTotalPoints',
      'resClassBadge', 'resOverallCgpa', 'resOverallPercent']) {
      document.getElementById(id).textContent = '—';
    }
    return;
  }

  // SGPA Math
  let sgpa = 0;
  if (totalCredits > 0) {
    sgpa = totalGradePoints / totalCredits;
  }

  // Percentage Math: SPPU official formula: (SGPA - 0.75) * 10
  let percent = 0;
  if (sgpa >= 0.75) {
    percent = (sgpa - 0.75) * 10;
  }

  // Update DOM
  document.getElementById('resSgpa').textContent = sgpa.toFixed(2);
  document.getElementById('resPercent').textContent = `Equivalent: ${percent.toFixed(2)}%`;
  document.getElementById('resTotalCredits').textContent = totalCredits;
  document.getElementById('resTotalPoints').textContent = totalGradePoints.toFixed(1);

  const classInfo = getAcademicClass(sgpa, hasFail);
  const classBadge = document.getElementById('resClassBadge');
  if (classBadge) {
    classBadge.textContent = classInfo.text;
    classBadge.style.color = classInfo.color;
    classBadge.style.borderColor = classInfo.color;
  }

  // Cumulative CGPA calculation
  const prevCreditsVal = parseFloat(document.getElementById('prevCredits').value) || 0;
  const prevCgpaVal = parseFloat(document.getElementById('prevCgpa').value) || 0;

  const overallCgpaEl = document.getElementById('resOverallCgpa');
  const overallPercentEl = document.getElementById('resOverallPercent');

  if (historyEntered && !invalidHistory && totalCredits > 0) {
    const prevPoints = prevCreditsVal * prevCgpaVal;
    const combinedCredits = prevCreditsVal + totalCredits;
    const combinedPoints = prevPoints + totalGradePoints;
    const cgpa = combinedPoints / combinedCredits;
    const cgpaPercent = cgpa >= 0.75 ? (cgpa - 0.75) * 10 : 0;

    overallCgpaEl.textContent = cgpa.toFixed(2);
    overallPercentEl.textContent = `${cgpaPercent.toFixed(2)}%`;
  } else {
    overallCgpaEl.textContent = '—';
    overallPercentEl.textContent = '—';
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Init with 5 sample subjects
document.addEventListener('DOMContentLoaded', () => {
  loadSamplePreset();
});
