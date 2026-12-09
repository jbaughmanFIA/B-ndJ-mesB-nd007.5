package com.holo.launcher.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class LauncherStore(context: Context) {
    private val prefs = context.getSharedPreferences("holo_launcher", Context.MODE_PRIVATE)

    var arrangement: Arrangement
        get() = runCatching { Arrangement.valueOf(prefs.getString("arrangement", "")!!) }
            .getOrDefault(Arrangement.AZ)
        set(v) = prefs.edit().putString("arrangement", v.name).apply()

    var columns: Int
        get() = prefs.getInt("columns", 4)
        set(v) = prefs.edit().putInt("columns", v).apply()

    var showSystem: Boolean
        get() = prefs.getBoolean("showSystem", false)
        set(v) = prefs.edit().putBoolean("showSystem", v).apply()

    var customOrder: List<String>
        get() = JSONArray(prefs.getString("customOrder", "[]")).let { a -> (0 until a.length()).map(a::getString) }
        set(v) = prefs.edit().putString("customOrder", JSONArray(v).toString()).apply()

    var folders: List<Folder>
        get() {
            val arr = JSONArray(prefs.getString("folders", "[]"))
            return (0 until arr.length()).map {
                val o = arr.getJSONObject(it)
                val apps = o.getJSONArray("apps")
                Folder(o.getString("id"), o.getString("name"), (0 until apps.length()).map(apps::getString))
            }
        }
        set(v) {
            val arr = JSONArray()
            v.forEach { f ->
                arr.put(JSONObject().put("id", f.id).put("name", f.name).put("apps", JSONArray(f.apps)))
            }
            prefs.edit().putString("folders", arr.toString()).apply()
        }
}
