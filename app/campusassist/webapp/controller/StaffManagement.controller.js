sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/m/Dialog",
  "sap/m/Button",
  "sap/m/Label",
  "sap/m/Input",
  "sap/m/Select",
  "sap/m/VBox",
  "sap/ui/core/Item"
], function (BaseController, JSONModel, Dialog, Button, Label, Input, Select, VBox, Item) {
  "use strict";

  return BaseController.extend("campusassist.controller.StaffManagement", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        activeTab: "pending",
        all: [],
        pendingUsers: [],
        filtered: [],
        departments: [],
        search: "",
        roleFilter: "ALL",
        approvalFilter: "ALL"
      }), "sm");

      this.getRouter().getRoute("staffManagement").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("sm");
      m.setProperty("/busy", true);
      try {
        var res = await Promise.all([
          this.models.odataGet("Users?$orderby=CreatedAt desc"),
          this.models.odataGet("Departments?$filter=IsActive eq true&$orderby=DepartmentName asc")
        ]);
        var allUsers = (res[0] && res[0].value) || [];
        var pending = allUsers.filter(function (u) { return u.ApprovalStatus === "Pending"; });
        m.setProperty("/all", allUsers);
        m.setProperty("/pendingUsers", pending);
        m.setProperty("/departments", (res[1] && res[1].value) || []);
        if (!pending.length && m.getProperty("/activeTab") === "pending") {
          m.setProperty("/activeTab", "all");
        }
        this.onApplyFilters();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onApplyFilters: function () {
      var m = this.getView().getModel("sm");
      var q = (m.getProperty("/search") || "").trim().toLowerCase();
      var role = m.getProperty("/roleFilter");
      var appr = m.getProperty("/approvalFilter");
      var rows = m.getProperty("/all") || [];

      m.setProperty("/filtered", rows.filter(function (u) {
        if (role !== "ALL" && u.Role !== role) return false;
        if (appr !== "ALL" && u.ApprovalStatus !== appr) return false;
        if (q) {
          var hay = ((u.FullName || "") + " " + (u.Email || "") + " " + (u.StudentRollNumber || "") + " " + (u.DepartmentName || "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      }));
    },

    onApproveUser: async function (oEvent) {
      var user = oEvent.getSource().getBindingContext("sm").getObject();
      var m = this.getView().getModel("sm");
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("approveRegistration", {
          UserID: user.ID,
          Approve: true,
          DepartmentID: user.Department_ID || null,
          Comment: "Approved via Administrator portal."
        });
        this.showToast("Approved " + user.FullName + " (" + user.Role + "). They can now sign in.");
        await this.onRefresh();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onRejectUser: async function (oEvent) {
      var user = oEvent.getSource().getBindingContext("sm").getObject();
      var m = this.getView().getModel("sm");
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("approveRegistration", {
          UserID: user.ID,
          Approve: false,
          DepartmentID: user.Department_ID || null,
          Comment: "Rejected via Administrator portal."
        });
        this.showToast("Rejected registration for " + user.FullName + ".");
        await this.onRefresh();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onOpenCreateUser: function () {
      var that = this;
      var depts = this.getView().getModel("sm").getProperty("/departments") || [];

      var oName = new Input({ width: "100%", placeholder: "Full Name" });
      var oEmail = new Input({ width: "100%", type: "Email", placeholder: "user@campus.edu" });
      var oPass = new Input({ width: "100%", type: "Password", placeholder: "Minimum 6 characters" });
      var oRole = new Select({ width: "100%", selectedKey: "Staff" });
      ["Staff", "Student", "Admin"].forEach(function (r) { oRole.addItem(new Item({ key: r, text: r })); });

      var oDept = new Select({ width: "100%" });
      oDept.addItem(new Item({ key: "", text: "— None —" }));
      depts.forEach(function (d) { oDept.addItem(new Item({ key: d.ID, text: d.DepartmentName })); });

      var oRoll = new Input({ width: "100%", placeholder: "Roll # (Students only)" });
      var oPhone = new Input({ width: "100%", placeholder: "+91-..." });

      var oDlg = new Dialog({
        title: "Create User Account",
        contentWidth: "420px",
        content: [
          new VBox({
            items: [
              new Label({ text: "Full Name", required: true }), oName,
              new Label({ text: "Email", required: true }).addStyleClass("sapUiTinyMarginTop"), oEmail,
              new Label({ text: "Initial Password", required: true }).addStyleClass("sapUiTinyMarginTop"), oPass,
              new Label({ text: "Role", required: true }).addStyleClass("sapUiTinyMarginTop"), oRole,
              new Label({ text: "Department (Staff)" }).addStyleClass("sapUiTinyMarginTop"), oDept,
              new Label({ text: "Roll Number (Student)" }).addStyleClass("sapUiTinyMarginTop"), oRoll,
              new Label({ text: "Phone" }).addStyleClass("sapUiTinyMarginTop"), oPhone
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Create",
          type: "Emphasized",
          press: async function () {
            if (!oPass.getValue() || oPass.getValue().length < 6) {
              that.showToast("Password must be at least 6 characters.");
              return;
            }
            oDlg.setBusy(true);
            try {
              await that.models.odataPost("createUserAccount", {
                FullName: oName.getValue().trim(),
                Email: oEmail.getValue().trim(),
                Password: oPass.getValue(),
                Role: oRole.getSelectedKey(),
                DepartmentID: oDept.getSelectedKey() || null,
                StudentRollNumber: oRoll.getValue().trim(),
                Phone: oPhone.getValue().trim()
              });
              oDlg.close();
              that.showToast("User account created.");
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

    onOpenEditUser: function (oEvent) {
      var that = this;
      var user = oEvent.getSource().getBindingContext("sm").getObject();
      var depts = this.getView().getModel("sm").getProperty("/departments") || [];

      var oName = new Input({ width: "100%", value: user.FullName });
      var oRole = new Select({ width: "100%", selectedKey: user.Role });
      ["Staff", "Student", "Admin"].forEach(function (r) { oRole.addItem(new Item({ key: r, text: r })); });

      var oDept = new Select({ width: "100%", selectedKey: user.Department_ID || "" });
      oDept.addItem(new Item({ key: "", text: "— None —" }));
      depts.forEach(function (d) { oDept.addItem(new Item({ key: d.ID, text: d.DepartmentName })); });

      var oPhone = new Input({ width: "100%", value: user.Phone || "" });

      var oDlg = new Dialog({
        title: "Edit User: " + user.Email,
        contentWidth: "420px",
        content: [
          new VBox({
            items: [
              new Label({ text: "Full Name", required: true }), oName,
              new Label({ text: "Role" }).addStyleClass("sapUiTinyMarginTop"), oRole,
              new Label({ text: "Department" }).addStyleClass("sapUiTinyMarginTop"), oDept,
              new Label({ text: "Phone" }).addStyleClass("sapUiTinyMarginTop"), oPhone
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Save",
          type: "Emphasized",
          press: async function () {
            oDlg.setBusy(true);
            try {
              await that.models.odataPost("updateUserAccount", {
                UserID: user.ID,
                FullName: oName.getValue().trim(),
                Role: oRole.getSelectedKey(),
                DepartmentID: oDept.getSelectedKey() || null,
                Phone: oPhone.getValue().trim(),
                IsActive: user.IsActive
              });
              oDlg.close();
              that.showToast("User updated.");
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

    onToggleActive: async function (oEvent) {
      var user = oEvent.getSource().getBindingContext("sm").getObject();
      var m = this.getView().getModel("sm");
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("updateUserAccount", {
          UserID: user.ID,
          FullName: user.FullName,
          Role: user.Role,
          DepartmentID: user.Department_ID || null,
          Phone: user.Phone || "",
          IsActive: !user.IsActive
        });
        this.showToast(user.FullName + " is now " + (!user.IsActive ? "Active" : "Inactive") + ".");
        await this.onRefresh();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    }
  });
});
