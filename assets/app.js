(function () {
  "use strict";

  const STORAGE_KEY = "workstudy-scheduler-v1";
  const DAYS = [
    { key: "mon", label: "周一", jsDay: 1 },
    { key: "tue", label: "周二", jsDay: 2 },
    { key: "wed", label: "周三", jsDay: 3 },
    { key: "thu", label: "周四", jsDay: 4 },
    { key: "fri", label: "周五", jsDay: 5 },
  ];
  const SLOTS = [
    { key: "12", label: "12节", range: "1-2节", time: "8:30-10:00" },
    { key: "34", label: "34节", range: "3-4节", time: "10:30-12:00" },
    { key: "56", label: "56节", range: "5-6节", time: "13:30-15:00" },
    { key: "78", label: "78节", range: "7-8节", time: "15:30-17:00" },
  ];

  const els = {
    tabs: document.querySelectorAll(".tab-button"),
    panels: document.querySelectorAll(".tab-panel"),
    studentCount: document.getElementById("studentCount"),
    officeCount: document.getElementById("officeCount"),
    requiredShiftCount: document.getElementById("requiredShiftCount"),
    unfilledCount: document.getElementById("unfilledCount"),
    studentForm: document.getElementById("studentForm"),
    studentNameInput: document.getElementById("studentNameInput"),
    studentTableBody: document.getElementById("studentTableBody"),
    studentEditor: document.getElementById("studentEditor"),
    removeStudentButton: document.getElementById("removeStudentButton"),
    officeForm: document.getElementById("officeForm"),
    officeNameInput: document.getElementById("officeNameInput"),
    officeSlotGrid: document.getElementById("officeSlotGrid"),
    resetOfficeFormButton: document.getElementById("resetOfficeFormButton"),
    officeList: document.getElementById("officeList"),
    officeSummaryText: document.getElementById("officeSummaryText"),
    queryDateInput: document.getElementById("queryDateInput"),
    querySummary: document.getElementById("querySummary"),
    availableStudentList: document.getElementById("availableStudentList"),
    generateScheduleButton: document.getElementById("generateScheduleButton"),
    exportScheduleButton: document.getElementById("exportScheduleButton"),
    scheduleNotice: document.getElementById("scheduleNotice"),
    scheduleTableBody: document.getElementById("scheduleTableBody"),
    exportDataButton: document.getElementById("exportDataButton"),
    importDataInput: document.getElementById("importDataInput"),
    backupExportButton: document.getElementById("backupExportButton"),
    backupImportInput: document.getElementById("backupImportInput"),
    saveStateText: document.getElementById("saveStateText"),
    toast: document.getElementById("toast"),
  };

  let state = loadState();
  let selectedStudentId = state.students[0]?.id || null;
  let editingOfficeId = null;
  let toastTimer = null;

  init();

  function init() {
    buildOfficeSlotGrid();
    bindEvents();
    setDefaultDate();
    render();
  }

  function bindEvents() {
    els.tabs.forEach((button) => {
      button.addEventListener("click", () => setActiveTab(button.dataset.tab));
    });

    els.studentForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = els.studentNameInput.value.trim();
      if (!name) {
        showToast("请先输入学生姓名。");
        return;
      }
      const student = createStudent({ name, sourceName: "手动添加" });
      state.students.push(student);
      selectedStudentId = student.id;
      els.studentNameInput.value = "";
      saveAndRender("已添加学生。");
    });

    els.removeStudentButton.addEventListener("click", () => {
      const student = getSelectedStudent();
      if (!student) return;
      const ok = window.confirm(`移除学生「${student.name}」？本地排班记录会同步更新。`);
      if (!ok) return;
      state.students = state.students.filter((item) => item.id !== student.id);
      state.schedule = state.schedule.filter((item) => item.studentId !== student.id);
      selectedStudentId = state.students[0]?.id || null;
      saveAndRender("已移除学生。");
    });

    els.officeForm.addEventListener("submit", (event) => {
      event.preventDefault();
      saveOfficeFromForm();
    });

    els.resetOfficeFormButton.addEventListener("click", () => resetOfficeForm());
    els.queryDateInput.addEventListener("change", renderDateQuery);
    els.generateScheduleButton.addEventListener("click", generateSchedule);
    els.exportScheduleButton.addEventListener("click", exportScheduleCsv);
    els.exportDataButton.addEventListener("click", exportJson);
    els.backupExportButton.addEventListener("click", exportJson);
    els.importDataInput.addEventListener("change", importJsonFromInput);
    els.backupImportInput.addEventListener("change", importJsonFromInput);
  }

  function setActiveTab(tab) {
    els.tabs.forEach((button) => {
      button.classList.toggle("active", button.dataset.tab === tab);
    });
    els.panels.forEach((panel) => {
      panel.classList.toggle("active", panel.id === `${tab}Panel`);
    });
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getEmptyState();
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (error) {
      console.warn(error);
      return getEmptyState();
    }
  }

  function getEmptyState() {
    return {
      version: 1,
      students: [],
      offices: [],
      schedule: [],
      generatedAt: null,
      updatedAt: null,
    };
  }

  function normalizeState(input) {
    const empty = getEmptyState();
    return {
      ...empty,
      ...input,
      students: Array.isArray(input.students) ? input.students.map(normalizeStudent) : [],
      offices: Array.isArray(input.offices) ? input.offices.map(normalizeOffice) : [],
      schedule: Array.isArray(input.schedule) ? input.schedule : [],
    };
  }

  function normalizeStudent(student) {
    return {
      id: student.id || makeId("stu"),
      name: student.name || "未命名学生",
      sourceName: student.sourceName || "手动添加",
      availability: normalizeAvailability(student.availability),
    };
  }

  function normalizeOffice(office) {
    return {
      id: office.id || makeId("office"),
      name: office.name || "未命名办公室",
      slots: Array.isArray(office.slots) ? office.slots.filter(isValidSlotId) : [],
    };
  }

  function normalizeAvailability(availability) {
    const normalized = {};
    DAYS.forEach((day) => {
      const values = availability?.[day.key] || [];
      normalized[day.key] = values.filter((slot) => SLOTS.some((item) => item.key === slot));
    });
    return normalized;
  }

  function saveState() {
    state.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      showToast("浏览器空间不足，数据没有保存成功。");
    }
  }

  function saveAndRender(message) {
    saveState();
    render();
    if (message) showToast(message);
  }

  function render() {
    renderStats();
    renderStudents();
    renderStudentEditor();
    renderOffices();
    renderDateQuery();
    renderSchedule();
    renderSaveState();
  }

  function renderStats() {
    const requirements = getRequirements();
    els.studentCount.textContent = state.students.length;
    els.officeCount.textContent = state.offices.length;
    els.requiredShiftCount.textContent = requirements.length;
    els.unfilledCount.textContent = state.schedule.filter((item) => !item.studentId).length;
  }

  function renderStudents() {
    els.studentTableBody.innerHTML = "";
    if (!state.students.length) {
      els.studentTableBody.appendChild(createEmptyRow("还没有学生。", 3));
      return;
    }

    state.students.forEach((student) => {
      const row = document.createElement("tr");
      row.classList.toggle("selected", student.id === selectedStudentId);
      row.innerHTML = `
        <td><strong>${escapeHtml(student.name)}</strong></td>
        <td>${countAvailability(student)} 个</td>
        <td>${escapeHtml(student.sourceName || "手动添加")}</td>
      `;
      row.addEventListener("click", () => {
        selectedStudentId = student.id;
        renderStudents();
        renderStudentEditor();
      });
      els.studentTableBody.appendChild(row);
    });
  }

  function renderStudentEditor() {
    const student = getSelectedStudent();
    els.removeStudentButton.disabled = !student;

    if (!student) {
      els.studentEditor.className = "empty-state";
      els.studentEditor.textContent = "选择一名学生后编辑空闲时间。";
      return;
    }

    els.studentEditor.className = "student-detail";

    els.studentEditor.innerHTML = `
      <label>
        <span>姓名</span>
        <input id="selectedStudentName" type="text" value="${escapeHtml(student.name)}">
      </label>
      <div class="student-summary">
        <strong>${countAvailability(student)} 个空闲时间段</strong>
        <p class="muted">手动维护</p>
      </div>
      <div class="availability-grid" id="studentAvailabilityGrid"></div>
      <div class="editor-actions">
        <button class="primary" id="saveStudentButton" type="button">保存空闲时间</button>
      </div>
    `;

    const grid = document.getElementById("studentAvailabilityGrid");
    buildAvailabilityGrid(grid, student.availability, "student");
    document.getElementById("saveStudentButton").addEventListener("click", () => {
      const name = document.getElementById("selectedStudentName").value.trim();
      if (!name) {
        showToast("学生姓名不能为空。");
        return;
      }
      student.name = name;
      student.availability = readGridAvailability(grid);
      pruneScheduleForStudent(student);
      saveAndRender("学生空闲时间已保存。");
    });
  }

  function buildAvailabilityGrid(container, availability, namespace) {
    container.innerHTML = "";
    DAYS.forEach((day) => {
      const group = document.createElement("section");
      group.className = "day-column";
      group.innerHTML = `<h3>${day.label}</h3>`;
      SLOTS.forEach((slot) => {
        const checked = availability?.[day.key]?.includes(slot.key) || false;
        group.appendChild(makeSlotCell(namespace, day.key, slot.key, slot.label, checked));
      });
      container.appendChild(group);
    });
  }

  function buildOfficeSlotGrid() {
    renderOfficeSlotGrid({});
  }

  function makeSlotCell(namespace, dayKey, slotKey, labelText, checked) {
    const label = document.createElement("label");
    label.className = "slot-cell";
    const id = `${namespace}-${dayKey}-${slotKey}-${makeId("chk")}`;
    label.innerHTML = `
      <input id="${id}" type="checkbox" data-day="${dayKey}" data-slot="${slotKey}" ${checked ? "checked" : ""}>
      <span>${labelText}</span>
    `;
    return label;
  }

  function renderOfficeSlotGrid(availability) {
    buildAvailabilityGrid(els.officeSlotGrid, availability, "office");
  }

  function readGridAvailability(container) {
    const availability = {};
    DAYS.forEach((day) => {
      availability[day.key] = [];
    });
    container.querySelectorAll("input[type='checkbox']").forEach((checkbox) => {
      if (checkbox.checked) {
        availability[checkbox.dataset.day].push(checkbox.dataset.slot);
      }
    });
    return availability;
  }

  function renderOffices() {
    const total = getRequirements().length;
    els.officeSummaryText.textContent = `${total} 个岗位时间`;
    els.officeList.innerHTML = "";
    if (!state.offices.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "还没有办公室。";
      els.officeList.appendChild(empty);
      return;
    }

    state.offices.forEach((office) => {
      const item = document.createElement("article");
      item.className = "office-item";
      item.innerHTML = `
        <div>
          <h3>${escapeHtml(office.name)}</h3>
          <div class="tag-row">${office.slots.map((slotId) => `<span class="tag">${formatSlotId(slotId)}</span>`).join("")}</div>
        </div>
        <div class="button-row">
          <button class="secondary" type="button" data-action="edit">编辑</button>
          <button class="secondary danger" type="button" data-action="remove">移除</button>
        </div>
      `;
      item.querySelector("[data-action='edit']").addEventListener("click", () => editOffice(office.id));
      item.querySelector("[data-action='remove']").addEventListener("click", () => removeOffice(office.id));
      els.officeList.appendChild(item);
    });
  }

  function saveOfficeFromForm() {
    const name = els.officeNameInput.value.trim();
    const availability = readGridAvailability(els.officeSlotGrid);
    const slots = flattenAvailability(availability);
    if (!name) {
      showToast("请先输入办公室名称。");
      return;
    }
    if (!slots.length) {
      showToast("请至少选择一个坐班时间。");
      return;
    }

    if (editingOfficeId) {
      const office = state.offices.find((item) => item.id === editingOfficeId);
      if (office) {
        office.name = name;
        office.slots = slots;
      }
    } else {
      state.offices.push({ id: makeId("office"), name, slots });
    }
    state.schedule = [];
    resetOfficeForm();
    saveAndRender("办公室已保存。");
  }

  function editOffice(id) {
    const office = state.offices.find((item) => item.id === id);
    if (!office) return;
    editingOfficeId = id;
    els.officeNameInput.value = office.name;
    const availability = {};
    DAYS.forEach((day) => {
      availability[day.key] = [];
    });
    office.slots.forEach((slotId) => {
      const [dayKey, slotKey] = slotId.split("-");
      if (availability[dayKey]) availability[dayKey].push(slotKey);
    });
    renderOfficeSlotGrid(availability);
    showToast(`正在编辑 ${office.name}。`);
  }

  function removeOffice(id) {
    const office = state.offices.find((item) => item.id === id);
    if (!office) return;
    const ok = window.confirm(`移除办公室「${office.name}」？本地排班记录会同步更新。`);
    if (!ok) return;
    state.offices = state.offices.filter((item) => item.id !== id);
    state.schedule = state.schedule.filter((item) => item.officeId !== id);
    if (editingOfficeId === id) resetOfficeForm();
    saveAndRender("已移除办公室。");
  }

  function resetOfficeForm() {
    editingOfficeId = null;
    els.officeNameInput.value = "";
    buildOfficeSlotGrid();
  }

  function renderDateQuery() {
    const date = parseDateInput(els.queryDateInput.value);
    if (!date) {
      els.querySummary.textContent = "请选择日期。";
      els.availableStudentList.innerHTML = "";
      return;
    }

    const day = DAYS.find((item) => item.jsDay === date.getDay());
    if (!day) {
      els.querySummary.textContent = `${formatDateLabel(date)} 不是周一至周五。`;
      els.availableStudentList.innerHTML = "";
      return;
    }

    const available = state.students
      .map((student) => ({
        student,
        slots: student.availability[day.key] || [],
      }))
      .filter((item) => item.slots.length)
      .sort((a, b) => a.student.name.localeCompare(b.student.name, "zh-Hans-CN"));

    els.querySummary.textContent = `${formatDateLabel(date)} ${day.label}，${available.length} 名学生有空闲时间。`;
    els.availableStudentList.innerHTML = "";
    if (!available.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "当天没有可用学生。";
      els.availableStudentList.appendChild(empty);
      return;
    }

    available.forEach(({ student, slots }) => {
      const item = document.createElement("article");
      item.className = "available-item";
      item.innerHTML = `
        <strong>${escapeHtml(student.name)}</strong>
        <div class="tag-row">${slots.map((slot) => `<span class="tag">${slot}节 ${slotTime(slot)}</span>`).join("")}</div>
      `;
      els.availableStudentList.appendChild(item);
    });
  }

  function generateSchedule() {
    const requirements = getRequirements();
    if (!requirements.length) {
      showToast("请先添加办公室和坐班时间。");
      return;
    }
    if (!state.students.length) {
      showToast("请先添加学生。");
      return;
    }

    const eligibleCounts = new Map();
    requirements.forEach((requirement) => {
      eligibleCounts.set(requirement.id, getEligibleStudents(requirement).length);
    });

    const sortedRequirements = requirements
      .slice()
      .sort((a, b) => {
        const byEligible = eligibleCounts.get(a.id) - eligibleCounts.get(b.id);
        if (byEligible !== 0) return byEligible;
        const byDay = dayIndex(a.dayKey) - dayIndex(b.dayKey);
        if (byDay !== 0) return byDay;
        const bySlot = slotIndex(a.slotKey) - slotIndex(b.slotKey);
        if (bySlot !== 0) return bySlot;
        return a.officeName.localeCompare(b.officeName, "zh-Hans-CN");
      });

    const assignedCounts = new Map(state.students.map((student) => [student.id, 0]));
    const sameTimeAssignments = new Set();
    const assignments = [];

    sortedRequirements.forEach((requirement) => {
      const eligible = getEligibleStudents(requirement)
        .filter((student) => !sameTimeAssignments.has(`${student.id}:${requirement.dayKey}-${requirement.slotKey}`))
        .sort((a, b) => {
          const byCount = (assignedCounts.get(a.id) || 0) - (assignedCounts.get(b.id) || 0);
          if (byCount !== 0) return byCount;
          const byFlex = countAvailability(a) - countAvailability(b);
          if (byFlex !== 0) return byFlex;
          return a.name.localeCompare(b.name, "zh-Hans-CN");
        });

      const selected = eligible[0] || null;
      if (selected) {
        assignedCounts.set(selected.id, (assignedCounts.get(selected.id) || 0) + 1);
        sameTimeAssignments.add(`${selected.id}:${requirement.dayKey}-${requirement.slotKey}`);
      }
      assignments.push({
        ...requirement,
        studentId: selected?.id || "",
        studentName: selected?.name || "",
      });
    });

    state.schedule = assignments.sort(sortScheduleItems);
    state.generatedAt = new Date().toISOString();
    saveAndRender("周排班已生成。");
    setActiveTab("schedule");
  }

  function getRequirements() {
    return state.offices.flatMap((office) =>
      office.slots.filter(isValidSlotId).map((slotId) => {
        const [dayKey, slotKey] = slotId.split("-");
        return {
          id: `${office.id}:${slotId}`,
          officeId: office.id,
          officeName: office.name,
          dayKey,
          slotKey,
        };
      })
    );
  }

  function getEligibleStudents(requirement) {
    return state.students.filter((student) => {
      return student.availability[requirement.dayKey]?.includes(requirement.slotKey);
    });
  }

  function renderSchedule() {
    els.scheduleTableBody.innerHTML = "";
    if (!state.schedule.length) {
      els.scheduleTableBody.appendChild(createEmptyRow("还没有生成排班。", 6));
      els.scheduleNotice.textContent = "排班以每周为单位生成；后续每周沿用同一份周排班。";
      return;
    }

    const unfilled = state.schedule.filter((item) => !item.studentId).length;
    const total = state.schedule.length;
    const generated = state.generatedAt ? formatDateTime(new Date(state.generatedAt)) : "刚刚";
    els.scheduleNotice.textContent = `已生成 ${total} 个岗位，未排 ${unfilled} 个。生成时间：${generated}。`;

    state.offices.forEach((office) => {
      const officeItems = state.schedule.filter((item) => item.officeId === office.id);
      if (!officeItems.length) return;
      const row = document.createElement("tr");
      const cells = DAYS.map((day) => {
        const dayItems = officeItems.filter((item) => item.dayKey === day.key).sort((a, b) => slotIndex(a.slotKey) - slotIndex(b.slotKey));
        return `<td><div class="schedule-cell">${dayItems.map(renderShiftLine).join("") || "<span class='muted'>无</span>"}</div></td>`;
      }).join("");
      row.innerHTML = `<td><strong>${escapeHtml(office.name)}</strong></td>${cells}`;
      els.scheduleTableBody.appendChild(row);
    });
  }

  function renderShiftLine(item) {
    const slot = SLOTS.find((entry) => entry.key === item.slotKey);
    const student = item.studentName || "缺人";
    const className = item.studentName ? "shift-line" : "shift-line unfilled";
    return `
      <div class="${className}">
        <strong>${slot?.label || item.slotKey} ${slot?.time || ""}</strong>
        <span>${escapeHtml(student)}</span>
      </div>
    `;
  }

  function renderSaveState() {
    if (!state.updatedAt) {
      els.saveStateText.textContent = "未保存";
      return;
    }
    els.saveStateText.textContent = `上次保存：${formatDateTime(new Date(state.updatedAt))}`;
  }

  function createStudent({ name, sourceName, availability }) {
    return {
      id: makeId("stu"),
      name,
      sourceName: sourceName || "手动添加",
      availability: normalizeAvailability(availability || {}),
    };
  }

  function countAvailability(student) {
    return DAYS.reduce((sum, day) => sum + (student.availability[day.key]?.length || 0), 0);
  }

  function flattenAvailability(availability) {
    const slots = [];
    DAYS.forEach((day) => {
      SLOTS.forEach((slot) => {
        if (availability[day.key]?.includes(slot.key)) {
          slots.push(`${day.key}-${slot.key}`);
        }
      });
    });
    return slots;
  }

  function pruneScheduleForStudent(student) {
    state.schedule = state.schedule.map((item) => {
      if (item.studentId !== student.id) return item;
      const stillAvailable = student.availability[item.dayKey]?.includes(item.slotKey);
      return stillAvailable ? { ...item, studentName: student.name } : { ...item, studentId: "", studentName: "" };
    });
  }

  function getSelectedStudent() {
    return state.students.find((student) => student.id === selectedStudentId) || null;
  }

  function isValidSlotId(slotId) {
    const [dayKey, slotKey] = String(slotId).split("-");
    return DAYS.some((day) => day.key === dayKey) && SLOTS.some((slot) => slot.key === slotKey);
  }

  function formatSlotId(slotId) {
    const [dayKey, slotKey] = slotId.split("-");
    const day = DAYS.find((item) => item.key === dayKey);
    const slot = SLOTS.find((item) => item.key === slotKey);
    return `${day?.label || dayKey} ${slot?.label || slotKey}`;
  }

  function slotTime(slotKey) {
    return SLOTS.find((slot) => slot.key === slotKey)?.time || "";
  }

  function dayIndex(dayKey) {
    return DAYS.findIndex((day) => day.key === dayKey);
  }

  function slotIndex(slotKey) {
    return SLOTS.findIndex((slot) => slot.key === slotKey);
  }

  function sortScheduleItems(a, b) {
    const byOffice = a.officeName.localeCompare(b.officeName, "zh-Hans-CN");
    if (byOffice !== 0) return byOffice;
    const byDay = dayIndex(a.dayKey) - dayIndex(b.dayKey);
    if (byDay !== 0) return byDay;
    return slotIndex(a.slotKey) - slotIndex(b.slotKey);
  }

  function setDefaultDate() {
    if (els.queryDateInput.value) return;
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    els.queryDateInput.value = `${yyyy}-${mm}-${dd}`;
  }

  function parseDateInput(value) {
    if (!value) return null;
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day);
  }

  function formatDateLabel(date) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function formatDateTime(date) {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    const hh = String(date.getHours()).padStart(2, "0");
    const min = String(date.getMinutes()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }

  function exportJson() {
    downloadFile(`workstudy-scheduler-${dateStamp()}.json`, JSON.stringify(state, null, 2), "application/json;charset=utf-8");
  }

  function importJsonFromInput(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const nextState = normalizeState(JSON.parse(reader.result));
        state = nextState;
        selectedStudentId = state.students[0]?.id || null;
        editingOfficeId = null;
        saveAndRender("JSON 数据已导入。");
      } catch (error) {
        console.warn(error);
        showToast("JSON 文件格式不正确。");
      }
    };
    reader.readAsText(file);
  }

  function exportScheduleCsv() {
    if (!state.schedule.length) {
      showToast("请先生成排班。");
      return;
    }
    const rows = [["办公室", "星期", "节次", "时间", "学生", "状态"]];
    state.schedule.forEach((item) => {
      const day = DAYS.find((entry) => entry.key === item.dayKey);
      const slot = SLOTS.find((entry) => entry.key === item.slotKey);
      rows.push([
        item.officeName,
        day?.label || item.dayKey,
        slot?.label || item.slotKey,
        slot?.time || "",
        item.studentName || "",
        item.studentName ? "已排" : "缺人",
      ]);
    });
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    downloadFile(`weekly-schedule-${dateStamp()}.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8");
  }

  function csvCell(value) {
    const text = String(value ?? "");
    if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function dateStamp() {
    const now = new Date();
    return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  }

  function createEmptyRow(text, colSpan) {
    const row = document.createElement("tr");
    row.innerHTML = `<td colspan="${colSpan}" class="muted">${escapeHtml(text)}</td>`;
    return row;
  }

  function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("show");
    }, 2600);
  }
})();
