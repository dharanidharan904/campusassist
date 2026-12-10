sap.ui.define([
  "sap/ui/core/UIComponent",
  "sap/ui/model/json/JSONModel",
  "sap/ui/Device",
  "campusassist/model/models"
], function (UIComponent, JSONModel, Device, models) {
  "use strict";

  return UIComponent.extend("campusassist.Component", {
    metadata: {
      manifest: "json"
    },

    init: function () {
      UIComponent.prototype.init.apply(this, arguments);

      this.setModel(models.createDeviceModel(), "device");

      var oSessionModel = new JSONModel({
        authenticated: false,
        user: null,
        navItems: [],
        unreadCount: 0,
        sideExpanded: !Device.system.phone,
        isPhone: Device.system.phone,
        authMode: "Local Development Auth",
        currentRoute: "login"
      });
      this.setModel(oSessionModel, "session");

      this._restoreSessionAndRoute();
    },

    _restoreSessionAndRoute: async function () {
      var oSession = this.getModel("session");
      try {
        var me = await models.apiFetch("/api/auth/me", { method: "GET" });
        if (me && me.user) {
          oSession.setProperty("/authenticated", true);
          oSession.setProperty("/user", me.user);
          oSession.setProperty("/navItems", this.getNavItemsForRole(me.user.Role));
          oSession.setProperty("/authMode", me.authMode || "Local Development Auth");
          await this.refreshUnreadCount();
        }
      } catch (e) {
        models.clearAuthToken();
        oSession.setProperty("/authenticated", false);
        oSession.setProperty("/user", null);
        oSession.setProperty("/navItems", []);
      }
      this.getRouter().initialize();
      this.enforceRouteAccess();
    },

    refreshUnreadCount: async function () {
      var oSession = this.getModel("session");
      if (!oSession.getProperty("/authenticated")) {
        oSession.setProperty("/unreadCount", 0);
        return;
      }
      try {
        var res = await models.odataGet("Notifications?$filter=IsRead eq false&$count=true&$top=1");
        var cnt = typeof res["@odata.count"] === "number" ? res["@odata.count"] : (res.value ? res.value.length : 0);
        oSession.setProperty("/unreadCount", cnt);
      } catch (e) {
        // Ignore transient badge refresh error
      }
    },

    getNavItemsForRole: function (role) {
      var common = [
        { text: "Notifications", icon: "sap-icon://bell", key: "notifications" },
        { text: "My Profile", icon: "sap-icon://employee", key: "profile" }
      ];
      if (role === "Admin") {
        return [
          { text: "Admin Dashboard", icon: "sap-icon://business-objects-experience", key: "adminDashboard" },
          { text: "All Complaints", icon: "sap-icon://table-view", key: "allComplaints" },
          { text: "Staff & Users", icon: "sap-icon://group", key: "staffManagement" },
          { text: "Departments & Settings", icon: "sap-icon://org-chart", key: "departmentManagement" },
          { text: "Reports & Analytics", icon: "sap-icon://bar-chart", key: "reports" }
        ].concat(common);
      }
      if (role === "Staff") {
        return [
          { text: "Staff Dashboard", icon: "sap-icon://home", key: "staffDashboard" },
          { text: "Assigned Complaints", icon: "sap-icon://task", key: "assignedComplaints" }
        ].concat(common);
      }
      return [
        { text: "Student Dashboard", icon: "sap-icon://home", key: "studentDashboard" },
        { text: "Submit Complaint", icon: "sap-icon://add-document", key: "submitComplaint" },
        { text: "My Complaints", icon: "sap-icon://list", key: "myComplaints" }
      ].concat(common);
    },

    getHomeRouteForRole: function (role) {
      if (role === "Admin") return "adminDashboard";
      if (role === "Staff") return "staffDashboard";
      return "studentDashboard";
    },

    enforceRouteAccess: function () {
      var oSession = this.getModel("session");
      var auth = oSession.getProperty("/authenticated");
      var user = oSession.getProperty("/user");
      var hash = window.location.hash.replace(/^#\/?/, "");

      if (!auth || !user) {
        if (hash && hash !== "login") {
          this.getRouter().navTo("login", {}, true);
        }
        return;
      }

      if (!hash || hash === "login") {
        this.getRouter().navTo(this.getHomeRouteForRole(user.Role), {}, true);
        return;
      }

      // Role guard
      if (hash.startsWith("admin/") && user.Role !== "Admin") {
        this.getRouter().navTo(this.getHomeRouteForRole(user.Role), {}, true);
      } else if (hash.startsWith("staff/") && user.Role !== "Staff" && user.Role !== "Admin") {
        this.getRouter().navTo(this.getHomeRouteForRole(user.Role), {}, true);
      }
    }
  });
});
