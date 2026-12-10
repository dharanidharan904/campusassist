sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.SubmitComplaint", {
    onInit: function () {
      this._selectedFile = null;
      this.getView().setModel(new JSONModel({
        busy: false,
        aiBusy: false,
        error: "",
        categories: [],
        selectedFileName: "",
        selectedFileSizeText: "",
        aiPreview: null,
        form: {
          Title: "",
          Category: "IT and Wi-Fi",
          Location: "",
          RoomNumber: "",
          Priority: "Medium",
          Description: ""
        }
      }), "sc");

      this.getRouter().getRoute("submitComplaint").attachPatternMatched(this._onMatched, this);
    },

    onAfterRendering: function () {
      var inputEl = document.getElementById("caComplaintFileInput");
      if (inputEl && !inputEl._caBound) {
        inputEl._caBound = true;
        inputEl.addEventListener("change", this._onNativeFileChange.bind(this));
      }
    },

    _onMatched: async function () {
      this._resetForm();
      try {
        var res = await this.models.odataGet("Categories?$filter=IsActive eq true&$orderby=CategoryName asc");
        var cats = (res && res.value) || [];
        if (cats.length) {
          this.getView().getModel("sc").setProperty("/categories", cats);
          this.getView().getModel("sc").setProperty("/form/Category", cats[0].CategoryName);
        }
      } catch (e) {}
    },

    _resetForm: function () {
      this._selectedFile = null;
      var inputEl = document.getElementById("caComplaintFileInput");
      if (inputEl) inputEl.value = "";
      var m = this.getView().getModel("sc");
      m.setProperty("/error", "");
      m.setProperty("/aiPreview", null);
      m.setProperty("/selectedFileName", "");
      m.setProperty("/selectedFileSizeText", "");
      m.setProperty("/form", {
        Title: "",
        Category: m.getProperty("/categories/0/CategoryName") || "IT and Wi-Fi",
        Location: "",
        RoomNumber: "",
        Priority: "Medium",
        Description: ""
      });
    },

    onPickFile: function () {
      var inputEl = document.getElementById("caComplaintFileInput");
      if (inputEl) inputEl.click();
    },

    onClearFile: function () {
      this._selectedFile = null;
      var inputEl = document.getElementById("caComplaintFileInput");
      if (inputEl) inputEl.value = "";
      var m = this.getView().getModel("sc");
      m.setProperty("/selectedFileName", "");
      m.setProperty("/selectedFileSizeText", "");
    },

    _onNativeFileChange: function (e) {
      var file = e.target.files && e.target.files[0];
      var m = this.getView().getModel("sc");
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        m.setProperty("/error", "Selected file exceeds the 5 MB limit.");
        this.onClearFile();
        return;
      }
      m.setProperty("/error", "");
      this._selectedFile = file;
      m.setProperty("/selectedFileName", file.name);
      m.setProperty("/selectedFileSizeText", this.formatFileSize(file.size));
    },

    onPreviewAI: async function () {
      var m = this.getView().getModel("sc");
      var title = (m.getProperty("/form/Title") || "").trim();
      var desc = (m.getProperty("/form/Description") || "").trim();
      m.setProperty("/error", "");

      if (!title && !desc) {
        m.setProperty("/error", "Enter a title or description first to preview AI classification.");
        return;
      }

      m.setProperty("/aiBusy", true);
      try {
        var res = await this.models.odataPost("previewAIClassification", {
          Title: title,
          Description: desc
        });
        m.setProperty("/aiPreview", res);
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/aiBusy", false);
      }
    },

    onApplyAiSuggestion: function () {
      var m = this.getView().getModel("sc");
      var ai = m.getProperty("/aiPreview");
      if (!ai) return;
      m.setProperty("/form/Category", ai.Category);
      m.setProperty("/form/Priority", ai.Priority);
      this.showToast("Applied recommended Category and Priority.");
    },

    onSubmit: async function () {
      var m = this.getView().getModel("sc");
      var f = m.getProperty("/form");
      m.setProperty("/error", "");

      if (!f.Title || f.Title.trim().length < 4) {
        m.setProperty("/error", "Please enter a descriptive complaint title (at least 4 characters).");
        return;
      }
      if (!f.Location || !f.Location.trim()) {
        m.setProperty("/error", "Please specify the campus building or location.");
        return;
      }
      if (!f.Description || f.Description.trim().length < 10) {
        m.setProperty("/error", "Please enter a detailed description (at least 10 characters).");
        return;
      }

      m.setProperty("/busy", true);
      try {
        var created = await this.models.odataPost("submitComplaint", {
          Title: f.Title.trim(),
          Description: f.Description.trim(),
          Category: f.Category,
          Location: f.Location.trim(),
          RoomNumber: (f.RoomNumber || "").trim(),
          Priority: f.Priority
        });

        if (this._selectedFile && created && created.ID) {
          var fd = new FormData();
          fd.append("file", this._selectedFile);
          await this.models.apiFetch("/api/complaints/" + created.ID + "/attachments", {
            method: "POST",
            body: fd
          });
        }

        await this.getOwnerComponent().refreshUnreadCount();
        this.showToast("Complaint " + created.ComplaintNumber + " submitted successfully!");
        this.navTo("complaintDetail", { id: created.ID });
      } catch (err) {
        m.setProperty("/error", err.message || "Failed to submit complaint.");
      } finally {
        m.setProperty("/busy", false);
      }
    }
  });
});
