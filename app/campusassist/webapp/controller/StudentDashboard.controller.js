sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.StudentDashboard", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        stats: { TotalComplaints: 0, PendingCount: 0, ResolvedCount: 0 },
        recentComplaints: [],
        notifications: []
      }), "sd");

      this.getRouter().getRoute("studentDashboard").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("sd");
      m.setProperty("/busy", true);
      try {
        var results = await Promise.all([
          this.models.odataGet("getDashboardStats()"),
          this.models.odataGet("Complaints?$orderby=CreatedAt desc&$top=6"),
          this.models.odataGet("Notifications?$orderby=CreatedAt desc&$top=5")
        ]);
        m.setProperty("/stats", results[0] || {});
        m.setProperty("/recentComplaints", (results[1] && results[1].value) || []);
        m.setProperty("/notifications", (results[2] && results[2].value) || []);
        await this.getOwnerComponent().refreshUnreadCount();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onGoSubmit: function () {
      this.navTo("submitComplaint");
    },

    onGoMyComplaints: function () {
      this.navTo("myComplaints");
    },

    onGoNotifications: function () {
      this.navTo("notifications");
    },

    onOpenComplaint: function (oEvent) {
      var id = oEvent.getSource().getBindingContext("sd").getProperty("ID");
      this.navTo("complaintDetail", { id: id });
    },

    onNotificationPress: async function (oEvent) {
      var ctx = oEvent.getSource().getBindingContext("sd");
      var notif = ctx.getObject();
      if (!notif.IsRead) {
        try {
          await this.models.odataPost("markNotificationRead", { NotificationID: notif.ID });
          ctx.getModel().setProperty(ctx.getPath() + "/IsRead", true);
          await this.getOwnerComponent().refreshUnreadCount();
        } catch (e) {}
      }
      if (notif.ComplaintID) {
        this.navTo("complaintDetail", { id: notif.ComplaintID });
      }
    }
  });
});
