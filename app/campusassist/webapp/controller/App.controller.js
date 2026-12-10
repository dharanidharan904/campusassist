sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/Device"
], function (BaseController, Device) {
  "use strict";

  return BaseController.extend("campusassist.controller.App", {
    onInit: function () {
      var oRouter = this.getRouter();
      oRouter.attachRouteMatched(this._onRouteMatched, this);
      Device.resize.attachHandler(this._onViewportResize, this);
    },

    _onViewportResize: function (mParams) {
      var oSession = this.getSessionModel();
      if (mParams && mParams.width <= 600) {
        oSession.setProperty("/sideExpanded", false);
      }
    },

    _onRouteMatched: function (oEvent) {
      var sRoute = oEvent.getParameter("name");
      var oSession = this.getSessionModel();
      oSession.setProperty("/currentRoute", sRoute);

      var auth = oSession.getProperty("/authenticated");
      var user = oSession.getProperty("/user");

      if (!auth && sRoute !== "login" && sRoute !== "loginExplicit") {
        this.navTo("login");
        return;
      }

      if (auth && user) {
        if (sRoute === "login" || sRoute === "loginExplicit") {
          this.navTo(this.getOwnerComponent().getHomeRouteForRole(user.Role));
          return;
        }
        this.getOwnerComponent().refreshUnreadCount();
      }

      // Auto-collapse drawer on Android/mobile after navigation for full screen view
      if (Device.system.phone || window.innerWidth <= 600) {
        oSession.setProperty("/sideExpanded", false);
      }
    },

    onToggleSideNav: function () {
      var oSession = this.getSessionModel();
      oSession.setProperty("/sideExpanded", !oSession.getProperty("/sideExpanded"));
    },

    onSideNavSelect: function (oEvent) {
      var key = oEvent.getParameter("item").getKey();
      if (key === "logout") {
        this.onLogout();
        return;
      }
      this.navTo(key);
    },

    onOpenNotifications: function () {
      this.navTo("notifications");
    },

    onOpenProfile: function () {
      this.navTo("profile");
    },

    onMobileHome: function () {
      var user = this.getSessionModel().getProperty("/user");
      if (user) {
        this.navTo(this.getOwnerComponent().getHomeRouteForRole(user.Role));
      }
    },

    onMobileSubmit: function () {
      this.navTo("submitComplaint");
    },

    onMobileTickets: function () {
      var role = this.getSessionModel().getProperty("/user/Role");
      if (role === "Admin") this.navTo("allComplaints");
      else if (role === "Staff") this.navTo("assignedComplaints");
      else this.navTo("myComplaints");
    },

    onLogout: async function () {
      try {
        await this.models.apiFetch("/api/auth/logout", { method: "POST" });
      } catch (e) {
        // Proceed with client logout regardless
      }
      this.models.clearAuthToken();
      var oSession = this.getSessionModel();
      oSession.setProperty("/authenticated", false);
      oSession.setProperty("/user", null);
      oSession.setProperty("/navItems", []);
      oSession.setProperty("/unreadCount", 0);
      this.showToast("Signed out successfully.");
      this.navTo("login");
    }
  });
});
