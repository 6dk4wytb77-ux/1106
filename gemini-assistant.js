export function initGeminiAssistant({ getContext, addTask, notify, generateContent, setupMessage }) {
  const $ = id => document.getElementById(id);
  const modal = $("geminiModal");
  const promptInput = $("geminiGoal");
  const deadlineInput = $("geminiDeadline");
  const status = $("geminiStatus");
  const results = $("geminiResults");
  let suggestions = [];

  function localDate(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function open() {
    deadlineInput.min = localDate();
    deadlineInput.value = localDate();
    status.textContent = "";
    results.replaceChildren();
    suggestions = [];
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    if (setupMessage) showError(setupMessage);
    setTimeout(() => promptInput.focus(), 50);
  }

  function close() {
    modal.hidden = true;
    if ($("taskModal").hidden) document.body.style.overflow = "";
  }

  function showError(message) {
    status.textContent = message;
    status.classList.add("is-error");
  }

  function parseResponse(text) {
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const value = JSON.parse(cleaned);
    if (!Array.isArray(value.tasks)) throw new Error("Gemini 沒有回傳可用的任務清單，請再試一次。");
    return value;
  }

  function normalizeTasks(items, subjects, deadline) {
    return items.slice(0, 6).map(item => {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date >= localDate() && item.date <= deadline
        ? item.date
        : localDate();
      const subject = subjects.includes(item.subject) ? item.subject : subjects[0] || "一般學習";
      const priority = ["high", "medium", "low"].includes(item.priority) ? item.priority : "medium";
      const duration = Math.min(240, Math.max(5, Math.round(Number(item.durationMinutes) / 5) * 5 || 30));
      return {
        name: String(item.title || "學習任務").trim().slice(0, 80),
        subject,
        date,
        dueDate: deadline,
        duration,
        priority,
        notes: String(item.notes || "").trim().slice(0, 500),
        start: "",
        end: "",
        done: false,
      };
    });
  }

  function renderSuggestions(summary = "") {
    if (!suggestions.length) {
      results.innerHTML = '<div class="ai-empty">Gemini 沒有產生任務，請補充目標後再試一次。</div>';
      return;
    }
    const summaryHtml = summary ? `<p class="ai-summary">${escapeHtml(summary)}</p>` : "";
    results.innerHTML = `${summaryHtml}<div class="ai-task-list">${suggestions.map((task, index) => `
      <article class="ai-task-card">
        <div class="ai-task-top"><strong>${escapeHtml(task.name)}</strong><button class="ai-add-one" type="button" data-add-ai-task="${index}">＋ 加入</button></div>
        <div class="ai-task-meta"><span>${escapeHtml(task.subject)}</span><span>${task.date}</span><span>${task.duration} 分鐘</span><span>${priorityLabel(task.priority)}</span></div>
        ${task.notes ? `<p>${escapeHtml(task.notes)}</p>` : ""}
      </article>`).join("")}</div>`;
    results.querySelectorAll("[data-add-ai-task]").forEach(button => {
      button.onclick = () => {
        const index = Number(button.dataset.addAiTask);
        const [task] = suggestions.splice(index, 1);
        if (!task) return;
        addTask(task);
        renderSuggestions();
        notify("Gemini 建議已加入行程");
      };
    });
  }

  async function generate() {
    const goal = promptInput.value.trim();
    const deadline = deadlineInput.value;
    if (!generateContent) return showError(setupMessage || "Gemini 目前無法使用，請稍後再試。");
    if (!goal) return showError("請描述你想學習或準備的內容。");
    if (!deadline || deadline < localDate()) return showError("請選擇今天或之後的完成期限。");

    const button = $("generateGeminiPlan");
    button.disabled = true;
    button.textContent = "Gemini 正在安排…";
    status.classList.remove("is-error");
    status.textContent = "正在整理適合你的學習步驟…";
    results.replaceChildren();

    try {
      const context = getContext();
      const openTasks = context.tasks.slice(0, 30).map(task => ({
        title: task.name,
        subject: task.subject,
        date: task.date,
        durationMinutes: task.duration || null,
      }));
      const prompt = [
        "你是繁體中文的個人學習規劃助理。根據使用者目標及未完成任務，規劃 2 到 6 個具體、循序漸進、份量合理的學習任務。",
        `今天日期：${localDate()}。所有任務日期必須在今天（含）到完成期限（含）之間。完成期限：${deadline}。`,
        `可用科目名稱：${JSON.stringify(context.subjects)}。每個任務的 subject 必須完全採用其中一個名稱。`,
        `目前未完成任務（僅供避開重複安排）：${JSON.stringify(openTasks)}。`,
        `使用者的目標與偏好：${goal.slice(0, 1200)}`,
        '只回傳 JSON 物件：{"summary":"繁體中文簡短摘要","tasks":[{"title":"任務名稱","subject":"可用科目名稱","date":"YYYY-MM-DD","durationMinutes":45,"priority":"high|medium|low","notes":"簡短提示"}]}。',
        "title 請簡短具體；durationMinutes 請給 15 到 120 的整數；priority 請選 high、medium 或 low；notes 可給一項簡短的完成提示。不要附加 Markdown。",
      ].join("\n\n");
      const text = await generateContent(prompt);
      if (!text) throw new Error("Gemini 沒有回傳內容，請確認目標描述後再試一次。");
      const result = parseResponse(text);
      suggestions = normalizeTasks(result.tasks, context.subjects, deadline);
      status.textContent = "請檢查建議內容，再逐項加入你的行程。";
      renderSuggestions(result.summary || "");
    } catch (error) {
      console.error("Gemini study plan generation failed", error);
      showError(error.message || "無法連線 Gemini，請確認 Firebase AI Logic 設定後再試。");
    } finally {
      button.disabled = false;
      button.textContent = "✦ 產生讀書計畫";
    }
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  }

  function priorityLabel(priority) {
    return ({ high: "高優先", medium: "中優先", low: "低優先" })[priority];
  }

  $("openGeminiPlanner").addEventListener("click", open);
  $("closeGeminiModal").addEventListener("click", close);
  $("cancelGeminiModal").addEventListener("click", close);
  $("generateGeminiPlan").addEventListener("click", generate);
  modal.addEventListener("click", event => {
    if (event.target === modal) close();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !modal.hidden) close();
  });
}
