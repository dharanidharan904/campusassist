sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/m/MessageToast",
  "sap/m/MessageBox",
  "campusassist/model/models"
], function (Controller, MessageToast, MessageBox, models) {
  "use strict";

  return Controller.extend("campusassist.controller.BaseController", {
    models: models,

    getRouter: function () {
      return this.getOwnerComponent().getRouter();
    },

    getSessionModel: function () {
      return this.getOwnerComponent().getModel("session");
    },

    navTo: function (routeName, params) {
      this.getRouter().navTo(routeName, params || {});
    },

    showToast: function (msg) {
      MessageToast.show(msg);
    },

    showError: function (err) {
      var msg = err && err.message ? err.message : String(err || "An unexpected error occurred.");
      MessageBox.error(msg);
    },

    formatStatusState: function (status) {
      return models.formatStatusState(status);
    },

    formatPriorityState: function (priority) {
      return models.formatPriorityState(priority);
    },

    formatDateTime: function (iso) {
      return models.formatDateTime(iso);
    },

    formatFileSize: function (bytes) {
      return models.formatFileSize(bytes);
    },

    formatOverdueText: function (dueAt, status) {
      return models.isOverdue(dueAt, status) ? "OVERDUE" : "On Track";
    },

    formatOverdueState: function (dueAt, status) {
      return models.isOverdue(dueAt, status) ? "Error" : "Success";
    },

    onNavBack: function () {
      var user = this.getSessionModel().getProperty("/user");
      var home = user ? this.getOwnerComponent().getHomeRouteForRole(user.Role) : "login";
      if (window.history.length > 1) {
        window.history.back();
      } else {
        this.navTo(home);
      }
    }
  });
});
