sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/m/Dialog",
  "sap/m/Button",
  "sap/m/Label",
  "sap/m/Input",
  "sap/m/TextArea",
  "sap/m/Select",
  "sap/m/CheckBox",
  "sap/m/VBox",
  "sap/ui/core/Item"
], function (BaseController, JSONModel, Dialog, Button, Label, Input, TextArea, Select, CheckBox, VBox, Item) {
  "use strict";

  return BaseController.extend("campusassist.controller.DepartmentManagement", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        departments: [],
        categories: [],
        settings: [],
        integrations: []
      }), "dm");

      this.getRouter().getRoute("departmentManagement").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("dm");
      m.setProperty("/busy", true);
      try {
        var res = await Promise.all([
          this.models.odataGet("Departments?$orderby=DepartmentName asc"),
          this.models.odataGet("Categories?$orderby=CategoryName asc"),
          this.models.odataGet("SystemSettings?$orderby=SettingKey asc"),
          this.models.odataGet("getIntegrationStatus()")
        ]);
        m.setProperty("/departments", (res[0] && res[0].value) || []);
        m.setProperty("/categories", (res[1] && res[1].value) || []);
        m.setProperty("/settings", (res[2] && res[2].value) || []);
        var intObj = res[3] || {};
        m.setProperty("/integrations", [intObj.AI, intObj.Email, intObj.BPAWorkflow, intObj.IntSuite].filter(Boolean));
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onEditDepartment: function (oEvent) {
      var dept = oEvent.getSource().getBindingContext("dm").getObject();
      this.onOpenDepartmentDialog(true, dept);
    },

    onOpenDepartmentDialog: function (isEdit, dept) {
      var that = this;
      var oName = new Input({ width: "100%", value: isEdit ? dept.DepartmentName : "" });
      var oDesc = new TextArea({ width: "100%", rows: 3, value: isEdit ? (dept.Description || "") : "" });
      var oEmail = new Input({ width: "100%", type: "Email", value: isEdit ? (dept.HeadEmail || "") : "" });
      var oSla = new Input({ width: "100%", type: "Number", value: isEdit ? String(dept.SLAHours || 48) : "24" });
      var oActive = new CheckBox({ text: "Department Active", selected: isEdit ? !!dept.IsActive : true });

      var oDlg = new Dialog({
        title: isEdit ? "Edit Department" : "New Department",
        contentWidth: "420px",
        content: [
          new VBox({
            items: [
              new Label({ text: "Department Name", required: true }), oName,
              new Label({ text: "Head Email" }).addStyleClass("sapUiTinyMarginTop"), oEmail,
              new Label({ text: "SLA Target Hours", required: true }).addStyleClass("sapUiTinyMarginTop"), oSla,
              new Label({ text: "Description" }).addStyleClass("sapUiTinyMarginTop"), oDesc,
              oActive.addStyleClass("sapUiTinyMarginTop")
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Save",
          type: "Emphasized",
          press: async function () {
            var payload = {
              DepartmentName: oName.getValue().trim(),
              HeadEmail: oEmail.getValue().trim(),
              SLAHours: parseInt(oSla.getValue(), 10) || 48,
              Description: oDesc.getValue().trim(),
              IsActive: oActive.getSelected()
            };
            if (!payload.DepartmentName) {
              that.showToast("Department Name is required.");
              return;
            }
            oDlg.setBusy(true);
            try {
              if (isEdit) {
                await that.models.odataPatch("Departments(" + dept.ID + ")", payload);
              } else {
                await that.models.odataPost("Departments", payload);
              }
              oDlg.close();
              that.showToast("Department saved.");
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

    onEditCategory: function (oEvent) {
      var cat = oEvent.getSource().getBindingContext("dm").getObject();
      this.onOpenCategoryDialog(true, cat);
    },

    onOpenCategoryDialog: function (isEdit, cat) {
      var that = this;
      var depts = this.getView().getModel("dm").getProperty("/departments") || [];
      var oName = new Input({ width: "100%", value: isEdit ? cat.CategoryName : "" });
      var oDesc = new TextArea({ width: "100%", rows: 2, value: isEdit ? (cat.Description || "") : "" });

      var oDept = new Select({ width: "100%", selectedKey: isEdit ? (cat.DefaultDepartment_ID || "") : "" });
      oDept.addItem(new Item({ key: "", text: "— None —" }));
      depts.forEach(function (d) { oDept.addItem(new Item({ key: d.ID, text: d.DepartmentName })); });

      var oPrio = new Select({ width: "100%", selectedKey: isEdit ? (cat.DefaultPriority || "Medium") : "Medium" });
      ["Low", "Medium", "High", "Critical"].forEach(function (p) { oPrio.addItem(new Item({ key: p, text: p })); });

      var oActive = new CheckBox({ text: "Category Active", selected: isEdit ? !!cat.IsActive : true });

      var oDlg = new Dialog({
        title: isEdit ? "Edit Category" : "New Category",
        contentWidth: "420px",
        content: [
          new VBox({
            items: [
              new Label({ text: "Category Name", required: true }), oName,
              new Label({ text: "Default Department" }).addStyleClass("sapUiTinyMarginTop"), oDept,
              new Label({ text: "Default Priority" }).addStyleClass("sapUiTinyMarginTop"), oPrio,
              new Label({ text: "Description" }).addStyleClass("sapUiTinyMarginTop"), oDesc,
              oActive.addStyleClass("sapUiTinyMarginTop")
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Save",
          type: "Emphasized",
          press: async function () {
            var payload = {
              CategoryName: oName.getValue().trim(),
              DefaultDepartment_ID: oDept.getSelectedKey() || null,
              DefaultPriority: oPrio.getSelectedKey(),
              Description: oDesc.getValue().trim(),
              IsActive: oActive.getSelected()
            };
            if (!payload.CategoryName) {
              that.showToast("Category Name is required.");
              return;
            }
            oDlg.setBusy(true);
            try {
              if (isEdit) {
                await that.models.odataPatch("Categories(" + cat.ID + ")", payload);
              } else {
                await that.models.odataPost("Categories", payload);
              }
              oDlg.close();
              that.showToast("Category saved.");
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

    onEditSetting: function (oEvent) {
      var that = this;
      var setting = oEvent.getSource().getBindingContext("dm").getObject();
      var oVal = new Input({ width: "100%", value: setting.SettingValue });
      var oDlg = new Dialog({
        title: "Edit Setting: " + setting.SettingKey,
        contentWidth: "380px",
        content: [
          new VBox({
            items: [
              new Label({ text: setting.Description || setting.SettingKey }),
              oVal.addStyleClass("sapUiTinyMarginTop")
            ]
          }).addStyleClass("sapUiSmallMargin")
        ],
        beginButton: new Button({
          text: "Update",
          type: "Emphasized",
          press: async function () {
            oDlg.setBusy(true);
            try {
              await that.models.odataPatch("SystemSettings(" + setting.ID + ")", {
                SettingValue: oVal.getValue().trim(),
                UpdatedBy: that.getSessionModel().getProperty("/user/FullName")
              });
              oDlg.close();
              that.showToast("Setting updated.");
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
