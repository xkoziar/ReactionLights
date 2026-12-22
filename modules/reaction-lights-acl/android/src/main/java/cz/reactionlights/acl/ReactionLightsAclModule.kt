package cz.reactionlights.acl

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val PENDING = "pending"
private const val CONNECTED = "connected"
private const val DISCONNECTED = "disconnected"
private const val BOOT_COUNT = "bootCount"

private object AclLinks {
  private var preferences: SharedPreferences? = null

  private fun preferences(context: Context): SharedPreferences {
    preferences?.let { return it }
    val store = context.getSharedPreferences("reaction-lights-acl", Context.MODE_PRIVATE)
    val boot = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
    if (boot >= 0 && store.getInt(BOOT_COUNT, -1) != boot) {
      store.edit().clear().putInt(BOOT_COUNT, boot).commit()
    }
    preferences = store
    return store
  }

  @Synchronized
  fun observe(context: Context, address: String): Boolean {
    val store = preferences(context)
    if (store.contains(address)) return false
    // Persist the attempt before opening GATT, including if Android kills the app during setup.
    return store.edit().putString(address, PENDING).commit()
  }

  @Synchronized
  fun state(context: Context, address: String): String =
    preferences(context).getString(address, DISCONNECTED) ?: DISCONNECTED

  @Synchronized
  fun markOpened(context: Context, address: String) {
    val store = preferences(context)
    if (store.getString(address, null) == PENDING) store.edit().putString(address, CONNECTED).commit()
  }

  @Synchronized
  fun closePending(context: Context, address: String) {
    val store = preferences(context)
    if (store.getString(address, null) == PENDING) store.edit().remove(address).commit()
  }

  @Synchronized
  fun onAclChanged(context: Context, address: String, connected: Boolean) {
    val store = preferences(context)
    if (!store.contains(address)) return
    if (connected) store.edit().putString(address, CONNECTED).commit()
    else store.edit().remove(address).commit()
  }

  @Synchronized
  fun onBluetoothOff(context: Context) {
    val store = preferences(context)
    val edit = store.edit()
    store.all.keys.filter { it != BOOT_COUNT }.forEach { edit.remove(it) }
    edit.commit()
  }
}

// Manifest delivery also records closure after the training process has exited.
class ReactionLightsAclReceiver : BroadcastReceiver() {
  @Suppress("DEPRECATION")
  override fun onReceive(context: Context, intent: Intent) {
    val connected = when (intent.action) {
      BluetoothDevice.ACTION_ACL_CONNECTED -> true
      BluetoothDevice.ACTION_ACL_DISCONNECTED -> false
      else -> return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      intent.getIntExtra(BluetoothDevice.EXTRA_TRANSPORT, BluetoothDevice.TRANSPORT_LE) != BluetoothDevice.TRANSPORT_LE
    ) return
    val device = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
    } else {
      intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
    } ?: return
    AclLinks.onAclChanged(context, device.address.uppercase(), connected)
  }
}

class ReactionLightsAclModule : Module() {
  private var receiverContext: Context? = null
  private val adapterReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action == BluetoothAdapter.ACTION_STATE_CHANGED &&
        intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR) == BluetoothAdapter.STATE_OFF
      ) AclLinks.onBluetoothOff(context)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ReactionLightsAcl")

    Function("observe") { address: String ->
      AclLinks.observe(context(), address.uppercase())
    }
    Function("getState") { address: String ->
      AclLinks.state(context(), address.uppercase())
    }
    Function("markOpened") { address: String ->
      AclLinks.markOpened(context(), address.uppercase())
    }
    Function("closePending") { address: String ->
      AclLinks.closePending(context(), address.uppercase())
    }

    OnDestroy {
      receiverContext?.unregisterReceiver(adapterReceiver)
      receiverContext = null
    }
  }

  @Synchronized
  private fun context(): Context {
    receiverContext?.let { return it }
    val context = requireNotNull(appContext.reactContext).applicationContext
    ContextCompat.registerReceiver(
      context, adapterReceiver, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED), ContextCompat.RECEIVER_EXPORTED
    )
    receiverContext = context
    val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
    if (adapter?.state == BluetoothAdapter.STATE_OFF) AclLinks.onBluetoothOff(context)
    return context
  }
}
