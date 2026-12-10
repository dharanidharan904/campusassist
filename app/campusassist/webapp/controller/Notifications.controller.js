sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.Notifications", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        filter: "all",
        all: [],
        filtered: []
      }), "nt");

      this.getRouter().getRoute("notifications").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("nt");
      m.setProperty("/busy", true);
      try {
        var res = await this.models.odataGet("Notifications?$orderby=CreatedAt desc");
        m.setProperty("/all", (res && res.value) || []);
        this.onFilterChange();
        await this.getOwnerComponent().refreshUnreadCount();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onFilterChange: function () {
      var m = this.getView().getModel("nt");
      var f = m.getProperty("/filter");
      var rows = m.getProperty("/all") || [];
      m.setProperty("/filtered", f === "unread" ? rows.filter(function (n) { return !n.IsRead; }) : rows);
    },

    onMarkAllRead: async function () {
      var m = this.getView().getModel("nt");
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("markAllNotificationsRead", {});
        this.showToast("All notifications marked as read.");
        await this.onRefresh();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onNotificationPress: async function (oEvent) {
      var notif = oEvent.getSource().getBindingContext("nt").getObject();
      if (!notif.IsRead) {
        try {
          await this.models.odataPost("markNotificationRead", { NotificationID: notif.ID });
          await this.getOwnerComponent().refreshUnreadCount();
        } catch (e) {}
      }
      if (notif.ComplaintID) {
        this.navTo("complaintDetail", { id: notif.ComplaintID });
      } else {
        await this.onRefresh();
      }
    }
  });
});
