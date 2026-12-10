sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.Login", {
    onInit: function () {
      var oModel = new JSONModel({
        activeTab: "login",
        email: "",
        password: "",
        error: "",
        info: "",
        regRole: "Student",
        regName: "",
        regEmail: "",
        regRoll: "",
        regDepartmentId: "",
        regPhone: "",
        regPassword: "",
        regError: "",
        regSuccess: "",
        departments: [],
        busy: false
      });
      this.getView().setModel(oModel, "login");
      this._loadPublicDepartments();
      this.getRouter().getRoute("login").attachPatternMatched(this._onLoginMatched, this);
      this.getRouter().getRoute("loginExplicit").attachPatternMatched(this._onLoginMatched, this);
    },

    _onLoginMatched: function () {
      var m = this.getView().getModel("login");
      m.setProperty("/email", "");
      m.setProperty("/password", "");
      m.setProperty("/error", "");
      m.setProperty("/info", "");
    },

    _loadPublicDepartments: async function () {
      try {
        var res = await this.models.apiFetch("/api/auth/departments", { method: "GET" });
        var depts = (res && res.departments) || [];
        var m = this.getView().getModel("login");
        m.setProperty("/departments", depts);
        if (depts.length) {
          m.setProperty("/regDepartmentId", depts[0].ID);
        }
      } catch (e) {
        // Ignore if offline
      }
    },

    onLoginSubmit: async function () {
      var m = this.getView().getModel("login");
      if (m.getProperty("/busy")) return;
      var email = (m.getProperty("/email") || "").trim();
      var password = m.getProperty("/password") || "";
      m.setProperty("/error", "");
      m.setProperty("/info", "");

      if (!email || !password) {
        m.setProperty("/error", "Please enter both email and password.");
        return;
      }

      m.setProperty("/busy", true);
      try {
        var res = await this.models.apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: email, password: password })
        });
        if (res && res.token) {
          this.models.setAuthToken(res.token);
        }
        await this._completeLogin(res.user);
      } catch (err) {
        m.setProperty("/error", err.message || "Sign in failed.");
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onRegisterSubmit: async function () {
      var m = this.getView().getModel("login");
      m.setProperty("/regError", "");
      m.setProperty("/regSuccess", "");

      var role = m.getProperty("/regRole") || "Student";
      var fullName = (m.getProperty("/regName") || "").trim();
      var email = (m.getProperty("/regEmail") || "").trim();
      var roll = (m.getProperty("/regRoll") || "").trim();
      var deptId = m.getProperty("/regDepartmentId") || null;
      var phone = (m.getProperty("/regPhone") || "").trim();
      var password = m.getProperty("/regPassword") || "";

      if (!fullName || !email || password.length < 6) {
        m.setProperty("/regError", "Full name, valid email, and password (min 6 characters) are required.");
        return;
      }
      if (role === "Staff" && !deptId) {
        m.setProperty("/regError", "Please select your department for Staff registration.");
        return;
      }

      m.setProperty("/busy", true);
      try {
        var res = await this.models.apiFetch("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            role: role,
            fullName: fullName,
            email: email,
            studentRollNumber: role === "Student" ? roll : "",
            departmentId: role === "Staff" ? deptId : null,
            phone: phone,
            password: password
          })
        });

        m.setProperty("/regName", "");
        m.setProperty("/regEmail", "");
        m.setProperty("/regRoll", "");
        m.setProperty("/regPhone", "");
        m.setProperty("/regPassword", "");
        m.setProperty("/regSuccess", (res && res.message) || "Registration submitted! An administrator must approve your account before you can sign in.");
        this.showToast("Registration submitted for administrator approval.");
      } catch (err) {
        m.setProperty("/regError", err.message || "Registration failed.");
      } finally {
        m.setProperty("/busy", false);
      }
    },

    _completeLogin: async function (user) {
      var oSession = this.getSessionModel();
      oSession.setProperty("/authenticated", true);
      oSession.setProperty("/user", user);
      oSession.setProperty("/navItems", this.getOwnerComponent().getNavItemsForRole(user.Role));
      oSession.setProperty("/sideExpanded", window.innerWidth > 600);
      await this.getOwnerComponent().refreshUnreadCount();
      this.getView().getModel("login").setProperty("/password", "");
      this.navTo(this.getOwnerComponent().getHomeRouteForRole(user.Role));
    }
  });
});
