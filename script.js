const STORAGE_KEY = "promptLibrary.prompts";
const NOTES_STORAGE_KEY = "promptLibrary.notes";

const promptForm = document.getElementById("promptForm");
const promptList = document.getElementById("promptList");
const sortSelect = document.getElementById("sortSelect");

let currentSort = "newest";

sortSelect.addEventListener("change", (e) => {
  currentSort = e.target.value;
  renderPrompts();
});

function getPrompts() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setPrompts(prompts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts));
    return true;
  } catch (error) {
    console.error("Failed to save prompts:", error);
    alert("Unable to save prompts. Storage may be full.");
    return false;
  }
}

function isValidIso8601(value) {
  if (typeof value !== "string") return false;
  const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  if (!isoPattern.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

function estimateTokens(text, isCode) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("estimateTokens: text must be a non-empty string.");
  }

  if (typeof isCode !== "boolean") {
    throw new Error("estimateTokens: isCode must be a boolean.");
  }

  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const characterCount = text.length;

  let min = 0.75 * wordCount;
  let max = 0.25 * characterCount;

  if (isCode) {
    min *= 1.3;
    max *= 1.3;
  }

  min = Math.max(1, Math.round(min));
  max = Math.max(min, Math.round(max));

  let confidence = "high";
  if (max > 5000) {
    confidence = "low";
  } else if (max >= 1000) {
    confidence = "medium";
  }

  return { min, max, confidence };
}

function trackModel(modelName, content) {
  if (typeof modelName !== "string") {
    throw new Error("trackModel: modelName must be a string.");
  }

  const model = modelName.trim();
  if (!model) {
    throw new Error("trackModel: modelName cannot be empty.");
  }

  if (model.length > 100) {
    throw new Error("trackModel: modelName must be 100 characters or fewer.");
  }

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("trackModel: content must be a non-empty string.");
  }

  const looksLikeCode = /(function\s|const\s|let\s|class\s|=>|\{|\}|;)/.test(content);
  const createdAt = new Date().toISOString();

  if (!isValidIso8601(createdAt)) {
    throw new Error("trackModel: generated createdAt is not valid ISO 8601.");
  }

  return {
    model,
    createdAt,
    updatedAt: createdAt,
    tokenEstimate: estimateTokens(content, looksLikeCode),
  };
}

function updateTimestamps(metadata) {
  if (!metadata || typeof metadata !== "object") {
    throw new Error("updateTimestamps: metadata must be an object.");
  }

  if (typeof metadata.model !== "string" || !metadata.model.trim()) {
    throw new Error("updateTimestamps: metadata.model must be a non-empty string.");
  }

  if (metadata.model.length > 100) {
    throw new Error("updateTimestamps: metadata.model must be 100 characters or fewer.");
  }

  if (!isValidIso8601(metadata.createdAt)) {
    throw new Error("updateTimestamps: metadata.createdAt must be a valid ISO 8601 string.");
  }

  const nextUpdatedAt = new Date().toISOString();
  if (!isValidIso8601(nextUpdatedAt)) {
    throw new Error("updateTimestamps: generated updatedAt is not valid ISO 8601.");
  }

  if (Date.parse(nextUpdatedAt) < Date.parse(metadata.createdAt)) {
    throw new Error("updateTimestamps: updatedAt must be greater than or equal to createdAt.");
  }

  return {
    ...metadata,
    updatedAt: nextUpdatedAt,
  };
}

function formatHumanReadableDate(isoDate) {
  if (!isValidIso8601(isoDate)) return "Invalid date";
  return new Date(isoDate).toLocaleString();
}

function getCreatedAtSortValue(prompt) {
  if (prompt.metadata && isValidIso8601(prompt.metadata.createdAt)) {
    return Date.parse(prompt.metadata.createdAt);
  }

  if (typeof prompt.createdAt === "number") {
    return prompt.createdAt;
  }

  return 0;
}

function getDisplayMetadata(prompt) {
  if (prompt.metadata && typeof prompt.metadata === "object") {
    return prompt.metadata;
  }

  return {
    model: "unknown-model",
    createdAt: new Date(prompt.createdAt || Date.now()).toISOString(),
    updatedAt: new Date(prompt.createdAt || Date.now()).toISOString(),
    tokenEstimate: estimateTokens(prompt.content || "fallback", false),
  };
}

function getPromptNotes() {
  const raw = localStorage.getItem(NOTES_STORAGE_KEY);
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function setPromptNotes(notesByPrompt) {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notesByPrompt));
    return true;
  } catch (error) {
    console.error("Failed to save notes:", error);
    alert("Unable to save notes. Storage may be full.");
    return false;
  }
}

function getNotesForPrompt(promptId) {
  const notesByPrompt = getPromptNotes();
  const notes = notesByPrompt[promptId];
  return Array.isArray(notes) ? notes : [];
}

function renderNotesList(promptId, listElement) {
  const notes = getNotesForPrompt(promptId);
  listElement.innerHTML = "";

  if (notes.length === 0) {
    const emptyItem = document.createElement("p");
    emptyItem.className = "notes-empty";
    emptyItem.textContent = "No notes yet.";
    listElement.append(emptyItem);
    return;
  }

  notes.forEach((note) => {
    const noteItem = document.createElement("div");
    noteItem.className = "note-item";
    noteItem.dataset.noteId = note.id;

    const noteText = document.createElement("textarea");
    noteText.className = "note-text";
    noteText.value = note.text;
    noteText.setAttribute("rows", "3");
    noteText.readOnly = true;

    const noteActions = document.createElement("div");
    noteActions.className = "note-actions";

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "note-edit-btn";
    editButton.dataset.action = "edit-note";
    editButton.textContent = "Edit";

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "note-save-btn";
    saveButton.dataset.action = "save-note";
    saveButton.textContent = "Save";
    saveButton.hidden = true;

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "note-delete-btn";
    deleteButton.dataset.action = "delete-note";
    deleteButton.textContent = "Delete";

    noteActions.append(editButton, saveButton, deleteButton);
    noteItem.append(noteText, noteActions);
    listElement.append(noteItem);
  });
}

function previewWords(text, wordCount = 14) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= wordCount) return words.join(" ");
  return `${words.slice(0, wordCount).join(" ")}...`;
}

function createPromptCard(prompt) {
  const card = document.createElement("article");
  card.className = "prompt-card";
  card.dataset.promptId = prompt.id;

  const heading = document.createElement("h3");
  heading.textContent = prompt.title;

  const preview = document.createElement("p");
  preview.className = "prompt-preview";
  preview.textContent = previewWords(prompt.content);

  const metadata = getDisplayMetadata(prompt);

  const metadataSection = document.createElement("section");
  metadataSection.className = "metadata-section";

  const modelLine = document.createElement("p");
  modelLine.className = "metadata-line";
  modelLine.textContent = `Model: ${metadata.model}`;

  const createdLine = document.createElement("p");
  createdLine.className = "metadata-line";
  createdLine.textContent = `Created: ${formatHumanReadableDate(metadata.createdAt)}`;

  const updatedLine = document.createElement("p");
  updatedLine.className = "metadata-line";
  updatedLine.textContent = `Updated: ${formatHumanReadableDate(metadata.updatedAt)}`;

  const tokenLine = document.createElement("p");
  tokenLine.className = `metadata-line token-confidence token-${metadata.tokenEstimate.confidence}`;
  tokenLine.textContent = `Tokens: ${metadata.tokenEstimate.min}-${metadata.tokenEstimate.max} (${metadata.tokenEstimate.confidence})`;

  metadataSection.append(modelLine, createdLine, updatedLine, tokenLine);

  const ratingContainer = document.createElement("div");
  ratingContainer.className = "star-rating";
  ratingContainer.setAttribute("aria-label", `Rating: ${prompt.rating || 0} out of 5 stars`);
  
  const currentRating = prompt.rating || 0;
  
  for (let i = 1; i <= 5; i++) {
    const star = document.createElement("span");
    star.className = "star";
    if (i <= currentRating) star.classList.add("active");
    star.textContent = "★";
    star.setAttribute("role", "button");
    star.setAttribute("aria-label", `Rate ${i} stars`);
    
    star.addEventListener("mouseenter", () => {
      Array.from(ratingContainer.children).forEach((s, index) => {
        if (index < i) s.classList.add("hover");
        else s.classList.remove("hover");
      });
    });
    
    star.addEventListener("mouseleave", () => {
      Array.from(ratingContainer.children).forEach((s) => s.classList.remove("hover"));
    });
    
    star.addEventListener("click", () => {
      try {
        const allPrompts = getPrompts();
        const pIndex = allPrompts.findIndex((p) => p.id === prompt.id);
        if (pIndex !== -1) {
          allPrompts[pIndex].rating = i;
          if (allPrompts[pIndex].metadata) {
            allPrompts[pIndex].metadata = updateTimestamps(allPrompts[pIndex].metadata);
          }
          if (!setPrompts(allPrompts)) return;
          renderPrompts();
        }
      } catch (error) {
        console.error(error);
        alert(error.message || "Failed to update rating metadata.");
      }
    });
    
    ratingContainer.appendChild(star);
  }

  const footer = document.createElement("div");
  footer.className = "card-footer";

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-btn";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", () => {
    const nextPrompts = getPrompts().filter((item) => item.id !== prompt.id);
    if (!setPrompts(nextPrompts)) return;

    const notesByPrompt = getPromptNotes();
    delete notesByPrompt[prompt.id];
    setPromptNotes(notesByPrompt);

    renderPrompts();
  });

  const notesSection = document.createElement("section");
  notesSection.className = "notes-section";
  notesSection.dataset.promptId = prompt.id;

  const notesTitle = document.createElement("h4");
  notesTitle.className = "notes-title";
  notesTitle.textContent = "Notes";

  const notesForm = document.createElement("form");
  notesForm.className = "notes-form";
  notesForm.dataset.promptId = prompt.id;

  const notesInput = document.createElement("textarea");
  notesInput.className = "note-input";
  notesInput.name = "noteText";
  notesInput.placeholder = "Add a note...";
  notesInput.rows = 3;

  const saveNoteButton = document.createElement("button");
  saveNoteButton.type = "submit";
  saveNoteButton.className = "save-note-btn";
  saveNoteButton.textContent = "Save Note";

  notesForm.append(notesInput, saveNoteButton);

  const notesList = document.createElement("div");
  notesList.className = "notes-list";
  notesList.dataset.promptId = prompt.id;
  renderNotesList(prompt.id, notesList);

  footer.append(deleteButton);
  notesSection.append(notesTitle, notesForm, notesList);
  card.append(heading, preview, metadataSection, ratingContainer, notesSection, footer);
  return card;
}

function addNote(promptId, noteText) {
  const trimmedText = noteText.trim();
  if (!trimmedText) return false;

  const notesByPrompt = getPromptNotes();
  const existingNotes = Array.isArray(notesByPrompt[promptId]) ? notesByPrompt[promptId] : [];

  existingNotes.unshift({
    id: crypto.randomUUID(),
    text: trimmedText,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  notesByPrompt[promptId] = existingNotes;
  return setPromptNotes(notesByPrompt);
}

function updateNote(promptId, noteId, noteText) {
  const trimmedText = noteText.trim();
  if (!trimmedText) return false;

  const notesByPrompt = getPromptNotes();
  const existingNotes = Array.isArray(notesByPrompt[promptId]) ? notesByPrompt[promptId] : [];
  const noteIndex = existingNotes.findIndex((note) => note.id === noteId);
  if (noteIndex === -1) return false;

  existingNotes[noteIndex] = {
    ...existingNotes[noteIndex],
    text: trimmedText,
    updatedAt: Date.now(),
  };

  notesByPrompt[promptId] = existingNotes;
  return setPromptNotes(notesByPrompt);
}

function deleteNote(promptId, noteId) {
  const notesByPrompt = getPromptNotes();
  const existingNotes = Array.isArray(notesByPrompt[promptId]) ? notesByPrompt[promptId] : [];
  notesByPrompt[promptId] = existingNotes.filter((note) => note.id !== noteId);
  return setPromptNotes(notesByPrompt);
}

function renderPrompts() {
  const allPrompts = getPrompts();
  promptList.innerHTML = "";

  if (allPrompts.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "empty-state";
    emptyMessage.textContent = "No prompts saved yet.";
    promptList.append(emptyMessage);
    return;
  }

  const displayPrompts = [...allPrompts];
  if (currentSort === "rating") {
    displayPrompts.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  } else {
    displayPrompts.sort((a, b) => getCreatedAtSortValue(b) - getCreatedAtSortValue(a));
  }

  displayPrompts.forEach((prompt) => {
    promptList.append(createPromptCard(prompt));
  });
}

promptForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const formData = new FormData(promptForm);
  const title = String(formData.get("promptTitle") || "").trim();
  const modelName = String(formData.get("modelName") || "").trim();
  const content = String(formData.get("promptContent") || "").trim();

  if (!title || !content || !modelName) return;

  try {
    const metadata = trackModel(modelName, content);

    const newPrompt = {
      id: crypto.randomUUID(),
      title,
      content,
      rating: 0,
      createdAt: Date.now(),
      metadata,
    };

    const prompts = getPrompts();
    prompts.unshift(newPrompt);
    if (!setPrompts(prompts)) return;

    promptForm.reset();
    renderPrompts();
  } catch (error) {
    console.error(error);
    alert(error.message || "Failed to create prompt metadata.");
  }
});

promptList.addEventListener("submit", (event) => {
  const form = event.target.closest(".notes-form");
  if (!form) return;

  event.preventDefault();

  const promptId = form.dataset.promptId;
  const input = form.querySelector(".note-input");
  if (!promptId || !input) return;

  const didSave = addNote(promptId, input.value);
  if (!didSave) return;

  input.value = "";

  const card = form.closest(".prompt-card");
  const notesList = card ? card.querySelector(".notes-list") : null;
  if (!notesList) return;

  renderNotesList(promptId, notesList);
});

promptList.addEventListener("click", (event) => {
  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;

  const noteItem = actionButton.closest(".note-item");
  const card = actionButton.closest(".prompt-card");
  if (!noteItem || !card) return;

  const promptId = card.dataset.promptId;
  const noteId = noteItem.dataset.noteId;
  const noteTextArea = noteItem.querySelector(".note-text");
  const editButton = noteItem.querySelector(".note-edit-btn");
  const saveButton = noteItem.querySelector(".note-save-btn");
  const notesList = card.querySelector(".notes-list");
  if (!promptId || !noteId || !noteTextArea || !editButton || !saveButton || !notesList) return;

  const action = actionButton.dataset.action;

  if (action === "edit-note") {
    noteTextArea.readOnly = false;
    noteTextArea.focus();
    editButton.hidden = true;
    saveButton.hidden = false;
  }

  if (action === "save-note") {
    const didSave = updateNote(promptId, noteId, noteTextArea.value);
    if (!didSave) return;

    noteTextArea.readOnly = true;
    editButton.hidden = false;
    saveButton.hidden = true;
    renderNotesList(promptId, notesList);
  }

  if (action === "delete-note") {
    const isConfirmed = window.confirm("Delete this note?");
    if (!isConfirmed) return;

    const didDelete = deleteNote(promptId, noteId);
    if (!didDelete) return;
    renderNotesList(promptId, notesList);
  }
});

renderPrompts();