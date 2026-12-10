sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.Profile", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        initials: "CA",
        form: {
          FullName: "",
          Phone: "",
          StudentRollNumber: ""
        },
        pw: {
          CurrentPassword: "",
          NewPassword: "",
          ConfirmPassword: ""
        }
      }), "pr");

      this.getRouter().getRoute("profile").attachPatternMatched(this._onMatched, this);
    },

    _onMatched: function () {
      var user = this.getSessionModel().getProperty("/user") || {};
      var m = this.getView().getModel("pr");
      var parts = (user.FullName || "CA").trim().split(/\s+/);
      var init = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]) : (parts[0].slice(0, 2));
      m.setProperty("/initials", init.toUpperCase());
      m.setProperty("/form", {
        FullName: user.FullName || "",
        Phone: user.Phone || "",
        StudentRollNumber: user.StudentRollNumber || ""
      });
    },

    onSave: async function () {
      var m = this.getView().getModel("pr");
      var f = m.getProperty("/form");
      if (!f.FullName || f.FullName.trim().length < 2) {
        this.showError("Full Name must be at least 2 characters.");
        return;
      }
      m.setProperty("/busy", true);
      try {
        var updated = await this.models.odataPost("updateMyProfile", {
          FullName: f.FullName.trim(),
          Phone: (f.Phone || "").trim(),
          StudentRollNumber: (f.StudentRollNumber || "").trim()
        });
        var oSession = this.getSessionModel();
        oSession.setProperty("/user/FullName", updated.FullName);
        oSession.setProperty("/user/Phone", updated.Phone);
        oSession.setProperty("/user/StudentRollNumber", updated.StudentRollNumber);
        this.showToast("Profile updated.");
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onChangePassword: async function () {
      var m = this.getView().getModel("pr");
      var pw = m.getProperty("/pw");
      if (!pw.CurrentPassword || !pw.NewPassword) {
        this.showError("Please enter your current and new password.");
        return;
      }
      if (pw.NewPassword.length < 6) {
        this.showError("New password must be at least 6 characters long.");
        return;
      }
      if (pw.NewPassword !== pw.ConfirmPassword) {
        this.showError("New password and confirmation do not match.");
        return;
      }
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("changeMyPassword", {
          CurrentPassword: pw.CurrentPassword,
          NewPassword: pw.NewPassword
        });
        m.setProperty("/pw", { CurrentPassword: "", NewPassword: "", ConfirmPassword: "" });
        this.showToast("Password updated successfully.");
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    }
  });
});
