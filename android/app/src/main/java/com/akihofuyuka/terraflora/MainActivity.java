package com.akihofuyuka.terraflora;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SaveStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
