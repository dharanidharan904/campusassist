sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/m/Dialog",
  "sap/m/Button",
  "sap/m/Label",
  "sap/m/Select",
  "sap/m/TextArea",
  "sap/m/CheckBox",
  "sap/m/RatingIndicator",
  "sap/m/VBox",
  "sap/ui/core/Item"
], function (BaseController, JSONModel, Dialog, Button, Label, Select, TextArea, CheckBox, RatingIndicator, VBox, Item) {
  "use strict";

  return BaseController.extend("campusassist.controller.ComplaintDetail", {
    onInit: function () {
      this._complaintId = null;
      this.getView().setModel(new JSONModel({
        busy: false,
        complaint: {},
        history: [],
        attachments: [],
        feedbacks: []
      }), "cd");

      this.getRouter().getRoute("complaintDetail").attachPatternMatched(this._onMatched, this);
      this.getRouter().getRoute("staffComplaintDetail").attachPatternMatched(this._onMatched, this);
    },

    onAfterRendering: function () {
      var inputEl = document.getElementById("caDetailFileInput");
      if (inputEl && !inputEl._caBound) {
        inputEl._caBound = true;
        inputEl.addEventListener("change", this._onDetailFilePicked.bind(this));
      }
    },

    _onMatched: function (oEvent) {
      this._complaintId = oEvent.getParameter("arguments").id;
      this.onRefresh();
    },

    onRefresh: async function () {
      if (!this._complaintId) return;
      var m = this.getView().getModel("cd");
      m.setProperty("/busy", true);
      try {
        var res = await this.models.odataGet(
          "Complaints(" + this._complaintId + ")?$expand=History($orderby=CreatedAt desc),Attachments($orderby=UploadedAt desc),FeedbackEntries($orderby=CreatedAt desc)"
        );
        m.setProperty("/complaint", res || {});
        m.setProperty("/history", (res && res.History) || []);
        m.setProperty("/attachments", (res && res.Attachments) || []);
        m.setProperty("/feedbacks", (res && res.FeedbackEntries) || []);
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onPickDetailFile: function () {
      var inputEl = document.getElementById("caDetailFileInput");
      if (inputEl) inputEl.click();
    },

    _onDetailFilePicked: async function (e) {
      var file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file || !this._complaintId) return;
      if (file.size > 5 * 1024 * 1024) {
        this.showError("File exceeds 5 MB maximum upload limit.");
        return;
      }
      var m = this.getView().getModel("cd");
      m.setProperty("/busy", true);
      try {
        var fd = new FormData();
        fd.append("file", file);
        await this.models.apiFetch("/api/complaints/" + this._complaintId + "/attachments", {
          method: "POST",
          body: fd
        });
        this.showToast("Attachment uploaded.");
        await this.onRefresh();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onDownloadAttachment: function (oEvent) {
      var attId = oEvent.getSource().getBindingContext("cd").getProperty("ID");
      window.open("/api/attachments/" + attId + "/download", "_blank");
    },

    onQuickStatus: async function (sNewStatus) {
      var m = this.getView().getModel("cd");
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("updateComplaintStatus", {
          ComplaintID: this._complaintId,
          NewStatus: sNewStatus,
          Comment: ""
        });
        this.showToast("Status updated to " + sNewStatus + ".");
        await this.onRefresh();
        await this.getOwnerComponent().refreshUnreadCount();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onOpenStatusReasonDialog: function (sNewStatus) {
      var that = this;
      var oReason = new TextArea({
        width: "100%",
        rows: 4,
        placeholder: sNewStatus === "Resolved"
          ? "Describe the resolution steps performed..."
          : "Enter a clear reason..."
      });
      var oDlg = new Dialog({
        title: "Update Status to " + sNewStatus,
        contentWidth: "420px",
        content: [
          new VBox({
            items: [
              new Label({ text: sNewStatus === "Resolved" ? "Resolution Summary" : "Reason (Required)", required: sNewStatus !== "Resolved" }),
              oReason
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Confirm",
          type: "Emphasized",
          press: async function () {
            var txt = (oReason.getValue() || "").trim();
            if ((sNewStatus === "Rejected" || sNewStatus === "Reopened") && !txt) {
              that.showToast("Please provide a reason.");
              return;
            }
            oDlg.setBusy(true);
            try {
              await that.models.odataPost("updateComplaintStatus", {
                ComplaintID: that._complaintId,
                NewStatus: sNewStatus,
                Comment: txt
              });
              oDlg.close();
              that.showToast("Status updated to " + sNewStatus + ".");
              await that.onRefresh();
              await that.getOwnerComponent().refreshUnreadCount();
            } catch (err) {
              that.showError(err);
            } finally {
              oDlg.setBusy(false);
            }
          }
        }),
        endButton: new Button({ text: "Cancel", press: function () { oDlg.close(); } }),
        afterClose: function () { oDlg.destroy(); }
      });
      oDlg.open();
    },

    onOpenNoteDialog: function (mode) {
      var that = this;
      var isInfo = mode === "info";
      var oNote = new TextArea({
        width: "100%",
        rows: 4,
        placeholder: isInfo ? "What additional information do you need from the student?" : "Enter work progress note..."
      });
      var oDlg = new Dialog({
        title: isInfo ? "Request Additional Information" : "Add Progress Note",
        contentWidth: "420px",
        content: [
          new VBox({
            items: [
              new Label({ text: isInfo ? "Question for Student" : "Progress Note", required: true }),
              oNote
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Send",
          type: "Emphasized",
          press: async function () {
            var txt = (oNote.getValue() || "").trim();
            if (!txt) {
              that.showToast("Message cannot be empty.");
              return;
            }
            oDlg.setBusy(true);
            try {
              if (isInfo) {
                await that.models.odataPost("requestMoreInfo", { ComplaintID: that._complaintId, Message: txt });
              } else {
                await that.models.odataPost("addProgressNote", { ComplaintID: that._complaintId, Note: txt });
              }
              oDlg.close();
              that.showToast(isInfo ? "Information request sent to student." : "Progress note added.");
              await that.onRefresh();
            } catch (err) {
              that.showError(err);
            } finally {
              oDlg.setBusy(false);
            }
          }
        }),
        endButton: new Button({ text: "Cancel", press: function () { oDlg.close(); } }),
        afterClose: function () { oDlg.destroy(); }
      });
      oDlg.open();
    },

    onOpenAssignDialog: async function () {
      var that = this;
      var comp = this.getView().getModel("cd").getProperty("/complaint");
      try {
        var res = await Promise.all([
          this.models.odataGet("Departments?$filter=IsActive eq true&$orderby=DepartmentName asc"),
          this.models.odataGet("Users?$filter=Role eq 'Staff' and IsActive eq true&$orderby=FullName asc")
        ]);
        var depts = (res[0] && res[0].value) || [];
        var staff = (res[1] && res[1].value) || [];

        var oDeptSel = new Select({ width: "100%", selectedKey: comp.Department_ID || (depts[0] && depts[0].ID) });
        depts.forEach(function (d) {
          oDeptSel.addItem(new Item({ key: d.ID, text: d.DepartmentName }));
        });

        var oStaffSel = new Select({ width: "100%", selectedKey: comp.AssignedStaff_ID || "" });
        oStaffSel.addItem(new Item({ key: "", text: "— Unassigned (Department Queue) —" }));
        staff.forEach(function (s) {
          oStaffSel.addItem(new Item({ key: s.ID, text: s.FullName + (s.DepartmentName ? " (" + s.DepartmentName + ")" : "") }));
        });

        var oPrioSel = new Select({ width: "100%", selectedKey: comp.Priority || "Medium" });
        ["Low", "Medium", "High", "Critical"].forEach(function (p) {
          oPrioSel.addItem(new Item({ key: p, text: p }));
        });

        var oOverrideChk = new CheckBox({ text: "Mark as Admin Overridden (if overriding AI suggestion)", selected: false });
        var oComment = new TextArea({ width: "100%", rows: 3, placeholder: "Assignment instructions for staff..." });

        var oDlg = new Dialog({
          title: "Assign Complaint " + comp.ComplaintNumber,
          contentWidth: "440px",
          content: [
            new VBox({
              items: [
                new Label({ text: "Department", required: true }),
                oDeptSel,
                new Label({ text: "Assign Active Staff Member" }).addStyleClass("sapUiTinyMarginTop"),
                oStaffSel,
                new Label({ text: "Priority" }).addStyleClass("sapUiTinyMarginTop"),
                oPrioSel,
                oOverrideChk.addStyleClass("sapUiTinyMarginTop"),
                new Label({ text: "Assignment Note" }).addStyleClass("sapUiTinyMarginTop"),
                oComment
              ]
            }).addStyleClass("sapUiSmallMargin")
          ],
          beginButton: new Button({
            text: "Save Assignment",
            type: "Emphasized",
            press: async function () {
              oDlg.setBusy(true);
              try {
                await that.models.odataPost("assignComplaint", {
                  ComplaintID: that._complaintId,
                  DepartmentID: oDeptSel.getSelectedKey() || null,
                  AssignedStaffID: oStaffSel.getSelectedKey() || null,
                  Priority: oPrioSel.getSelectedKey(),
                  Comment: (oComment.getValue() || "").trim(),
                  OverrideAI: oOverrideChk.getSelected()
                });
                oDlg.close();
                that.showToast("Assignment saved.");
                await that.onRefresh();
                await that.getOwnerComponent().refreshUnreadCount();
              } catch (err) {
                that.showError(err);
              } finally {
                oDlg.setBusy(false);
              }
            }
          }),
          endButton: new Button({ text: "Cancel", press: function () { oDlg.close(); } }),
          afterClose: function () { oDlg.destroy(); }
        });
        oDlg.open();
      } catch (err) {
        this.showError(err);
      }
    },

    onOpenFeedbackDialog: function () {
      var that = this;
      var oRating = new RatingIndicator({ value: 5, maxValue: 5 });
      var oResolvedChk = new CheckBox({ text: "My issue was successfully resolved", selected: true });
      var oComment = new TextArea({ width: "100%", rows: 3, placeholder: "Share your feedback on resolution speed and quality..." });

      var oDlg = new Dialog({
        title: "Rate Resolution",
        contentWidth: "400px",
        content: [
          new VBox({
            items: [
              new Label({ text: "Overall Rating (1 to 5 Stars)", required: true }),
              oRating,
              oResolvedChk.addStyleClass("sapUiTinyMarginTop"),
              new Label({ text: "Comments" }).addStyleClass("sapUiTinyMarginTop"),
              oComment
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Submit Feedback",
          type: "Emphasized",
          press: async function () {
            oDlg.setBusy(true);
            try {
              await that.models.odataPost("submitFeedback", {
                ComplaintID: that._complaintId,
                Rating: Math.round(oRating.getValue()) || 5,
                Comments: (oComment.getValue() || "").trim(),
                IsIssueResolved: oResolvedChk.getSelected()
              });
              oDlg.close();
              that.showToast("Thank you for your feedback!");
              await that.onRefresh();
            } catch (err) {
              that.showError(err);
            } finally {
              oDlg.setBusy(false);
            }
          }
        }),
        endButton: new Button({ text: "Cancel", press: function () { oDlg.close(); } }),
        afterClose: function () { oDlg.destroy(); }
      });
      oDlg.open();
    }
  });
});
