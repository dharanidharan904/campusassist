sap.ui.define([
  "sap/ui/model/json/JSONModel",
  "sap/ui/Device"
], function (JSONModel, Device) {
  "use strict";

  var TOKEN_KEY = "campusassist_token";
  var _memoryToken = null;

  function getAuthToken() {
    if (_memoryToken) return _memoryToken;
    try {
      return window.sessionStorage ? (window.sessionStorage.getItem(TOKEN_KEY) || "") : "";
    } catch (e) {
      return "";
    }
  }

  function setAuthToken(token) {
    _memoryToken = token || "";
    try {
      if (window.sessionStorage) {
        if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
        else window.sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (e) {}
  }

  function clearAuthToken() {
    setAuthToken("");
  }

  async function apiFetch(url, options) {
    var opts = Object.assign({
      credentials: "same-origin",
      headers: {}
    }, options || {});

    opts.headers = Object.assign({}, opts.headers);
    var token = getAuthToken();
    if (token && !opts.headers["Authorization"]) {
      opts.headers["Authorization"] = "Bearer " + token;
    }

    if (opts.body && !(opts.body instanceof FormData) && !opts.headers["Content-Type"]) {
      opts.headers["Content-Type"] = "application/json";
    }

    var resp = await fetch(url, opts);
    var contentType = resp.headers.get("content-type") || "";
    var data = null;
    if (contentType.includes("application/json")) {
      data = await resp.json();
    } else {
      var txt = await resp.text();
      data = txt ? { message: txt } : null;
    }

    if (!resp.ok) {
      var errMsg =
        (data && data.error && (data.error.message || data.error)) ||
        (data && data.message) ||
        ("Request failed with HTTP " + resp.status);
      var err = new Error(errMsg);
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  function odataGet(path) {
    return apiFetch("/odata/v4/campus-assist/" + path, { method: "GET" });
  }

  function odataPost(path, payload) {
    return apiFetch("/odata/v4/campus-assist/" + path, {
      method: "POST",
      body: JSON.stringify(payload || {})
    });
  }

  function odataPatch(path, payload) {
    return apiFetch("/odata/v4/campus-assist/" + path, {
      method: "PATCH",
      body: JSON.stringify(payload || {})
    });
  }

  function odataDelete(path) {
    return apiFetch("/odata/v4/campus-assist/" + path, { method: "DELETE" });
  }

  function formatStatusState(status) {
    switch (status) {
      case "Resolved":
      case "Closed":
        return "Success";
      case "In Progress":
      case "Assigned":
        return "Information";
      case "Under Review":
      case "Submitted":
      case "Reopened":
        return "Warning";
      case "Rejected":
        return "Error";
      default:
        return "None";
    }
  }

  function formatPriorityState(priority) {
    switch (priority) {
      case "Critical":
        return "Error";
      case "High":
        return "Warning";
      case "Medium":
        return "Information";
      case "Low":
      default:
        return "Success";
    }
  }

  function formatDateTime(iso) {
    if (!iso) return "—";
    try {
      var d = new Date(iso);
      return d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (e) {
      return iso;
    }
  }

  function formatFileSize(bytes) {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function isOverdue(dueAt, status) {
    if (!dueAt) return false;
    if (["Resolved", "Closed", "Rejected"].indexOf(status) !== -1) return false;
    return new Date(dueAt).getTime() < Date.now();
  }

  function escapeSvgText(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildHorizontalBarSvg(items, color) {
    if (!items || !items.length) {
      return "<div style='padding:1rem;color:#64748b;font-size:0.9rem;'>No data matches current filters.</div>";
    }
    var maxVal = Math.max.apply(null, items.map(function (i) { return Number(i.Count || 0); })) || 1;
    var rowH = 34;
    var height = items.length * rowH + 16;
    var barColor = color || "#0070f2";

    var rowsSvg = items.map(function (item, idx) {
      var y = idx * rowH + 8;
      var count = Number(item.Count || 0);
      var pct = Math.max(4, Math.round((count / maxVal) * 210));
      var label = escapeSvgText(item.Name || "Unknown");
      if (label.length > 22) label = label.slice(0, 20) + "…";
      return (
        "<text x='4' y='" + (y + 18) + "' font-size='12' fill='#1d2d3e' font-family='sans-serif'>" + label + "</text>" +
        "<rect x='155' y='" + (y + 5) + "' width='215' height='16' rx='8' fill='#eef2f7'/>" +
        "<rect x='155' y='" + (y + 5) + "' width='" + pct + "' height='16' rx='8' fill='" + barColor + "'/>" +
        "<text x='380' y='" + (y + 18) + "' font-size='12' font-weight='700' fill='#1d2d3e' font-family='sans-serif'>" + count + "</text>"
      );
    }).join("");

    return "<svg viewBox='0 0 420 " + height + "' style='width:100%;max-width:460px;height:auto;display:block;'>" + rowsSvg + "</svg>";
  }

  function buildMonthlyTrendSvg(items) {
    if (!items || !items.length) {
      return "<div style='padding:1rem;color:#64748b;font-size:0.9rem;'>No monthly trend data available.</div>";
    }
    var maxVal = Math.max.apply(null, items.map(function (i) { return Number(i.Total || 0); })) || 1;
    var colW = 68;
    var width = Math.max(320, items.length * colW + 40);
    var height = 190;
    var baseLine = 145;

    var cols = items.map(function (item, idx) {
      var x = 28 + idx * colW;
      var totalH = Math.max(4, Math.round((Number(item.Total || 0) / maxVal) * 105));
      var resH = Math.max(0, Math.round((Number(item.Resolved || 0) / maxVal) * 105));
      return (
        "<rect x='" + x + "' y='" + (baseLine - totalH) + "' width='20' height='" + totalH + "' rx='4' fill='#0070f2'/>" +
        "<rect x='" + (x + 24) + "' y='" + (baseLine - resH) + "' width='20' height='" + resH + "' rx='4' fill='#188918'/>" +
        "<text x='" + (x + 10) + "' y='" + (baseLine - totalH - 5) + "' font-size='10' text-anchor='middle' fill='#0070f2' font-family='sans-serif'>" + item.Total + "</text>" +
        "<text x='" + (x + 34) + "' y='" + (baseLine - resH - 5) + "' font-size='10' text-anchor='middle' fill='#188918' font-family='sans-serif'>" + item.Resolved + "</text>" +
        "<text x='" + (x + 22) + "' y='166' font-size='11' text-anchor='middle' fill='#475569' font-family='sans-serif'>" + escapeSvgText(item.Month) + "</text>"
      );
    }).join("");

    var legend =
      "<rect x='28' y='176' width='10' height='10' rx='2' fill='#0070f2'/><text x='42' y='185' font-size='11' fill='#334155' font-family='sans-serif'>Submitted</text>" +
      "<rect x='115' y='176' width='10' height='10' rx='2' fill='#188918'/><text x='129' y='185' font-size='11' fill='#334155' font-family='sans-serif'>Resolved/Closed</text>";

    return "<svg viewBox='0 0 " + width + " " + height + "' style='width:100%;max-width:540px;height:auto;display:block;'>" +
      "<line x1='16' y1='" + baseLine + "' x2='" + (width - 16) + "' y2='" + baseLine + "' stroke='#cbd5e1' stroke-width='1'/>" +
      cols + legend + "</svg>";
  }

  return {
    createDeviceModel: function () {
      var oModel = new JSONModel(Device);
      oModel.setDefaultBindingMode("OneWay");
      return oModel;
    },
    getAuthToken: getAuthToken,
    setAuthToken: setAuthToken,
    clearAuthToken: clearAuthToken,
    apiFetch: apiFetch,
    odataGet: odataGet,
    odataPost: odataPost,
    odataPatch: odataPatch,
    odataDelete: odataDelete,
    formatStatusState: formatStatusState,
    formatPriorityState: formatPriorityState,
    formatDateTime: formatDateTime,
    formatFileSize: formatFileSize,
    isOverdue: isOverdue,
    buildHorizontalBarSvg: buildHorizontalBarSvg,
    buildMonthlyTrendSvg: buildMonthlyTrendSvg
  };
});
